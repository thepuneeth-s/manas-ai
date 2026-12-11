from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from html import escape
import re
from typing import Any

from app.core.config import settings
from app.core.connector_crypto import decrypt_connector_secret
from app.db.connector_device_tokens import list_active_device_tokens, revoke_device_token
from app.db.connector_state import load_connector_runtime_state
from app.db.connector_sms_numbers import get_active_user_phone_number
from app.db.connector_tokens import load_google_connector_token, revoke_google_connector_token
from app.api.routes.connectors import (
    GmailAutoSummaryRequest,
    build_personalized_email_body,
    build_personalized_email_html,
    build_personalized_email_subject,
)
from app.services.google import GoogleCalendarService, GmailService
from app.services.notifications import send_push_to_device_tokens, send_sms_to_phone_number


def _clean_setting(value: str) -> str:
    return value.strip().strip("'").strip('"')


def _compact_text(value: str, max_length: int) -> str:
    compact = ' '.join((value or '').strip().split())
    if len(compact) <= max_length:
        return compact

    return f"{compact[:max_length].rstrip()}..."


_LOW_SIGNAL_PHRASES = {
    'hi', 'hello', 'hey', 'yo', 'hii', 'hiii', 'helo', 'hola',
    'ok', 'okay', 'k', 'kk', 'sure', 'yes', 'no', 'yep', 'nope',
    'fine', 'good', 'great', 'cool', 'nice', 'awesome',
    'thanks', 'thank you', 'thx', 'ty', 'tq',
    'bye', 'goodbye', 'see you', 'see ya', 'later',
    'lol', 'haha', 'hahaha',
}

_INTENT_KEYWORDS = {
    'remind', 'reminder', 'alert', 'notify', 'schedule', 'calendar', 'meeting',
    'plan', 'list', 'steps', 'guide', 'help', 'explain', 'summary',
    'travel', 'trip', 'itinerary', 'hotel', 'flight', 'vacation',
    'study', 'exam', 'test', 'interview', 'career', 'resume',
    'birthday', 'anniversary', 'celebration', 'party', 'wish',
    'project', 'deadline', 'submission', 'finance', 'budget',
}

_QUESTION_STARTERS = {'what', 'why', 'how', 'when', 'where', 'who', 'which', 'can', 'should', 'could', 'tell'}


def _normalize_text(value: str) -> str:
    return re.sub(r'[^a-z0-9\s]', ' ', (value or '').lower()).strip()


def _is_low_signal_message(value: str) -> bool:
    normalized = _normalize_text(value)
    if not normalized:
        return True

    if normalized in _LOW_SIGNAL_PHRASES:
        return True

    words = normalized.split()
    if len(words) <= 2 and all(word in _LOW_SIGNAL_PHRASES for word in words):
        return True

    return False


def _should_dispatch_chat(user_message: str) -> bool:
    normalized = _normalize_text(user_message)
    if _is_low_signal_message(normalized):
        return False

    if any(keyword in normalized for keyword in _INTENT_KEYWORDS):
        return True

    words = normalized.split()
    if words and words[0] in _QUESTION_STARTERS:
        return True

    if '?' in user_message:
        return True

    return len(normalized) >= 24


@dataclass
class GoogleConnection:
    account_email: str
    refresh_token: str


def _load_google_connection(user_id: str) -> GoogleConnection | None:
    record = load_google_connector_token(user_id)
    if not record:
        return None

    account_email = str(record.get('account_email') or '').strip()
    encrypted_refresh_token = str(record.get('refresh_token_encrypted') or '').strip()
    if not account_email or not encrypted_refresh_token:
        return None

    secret_key = _clean_setting(settings.secret_key)
    if not secret_key:
        raise RuntimeError('SECRET_KEY is required for connector token decryption.')

    try:
        refresh_token = decrypt_connector_secret(secret_key, encrypted_refresh_token)
    except ValueError as exc:
        revoke_google_connector_token(user_id)
        raise RuntimeError('Stored Google connector token could not be decrypted. Reconnect Google OAuth.') from exc

    if not refresh_token:
        return None

    return GoogleConnection(account_email=account_email, refresh_token=refresh_token)


def _build_gmail_service(connection: GoogleConnection) -> GmailService:
    client_id = _clean_setting(settings.google_oauth_client_id)
    client_secret = _clean_setting(settings.google_oauth_client_secret)
    token_url = _clean_setting(settings.google_oauth_token_url) or 'https://oauth2.googleapis.com/token'

    return GmailService(
        client_id=client_id,
        client_secret=client_secret,
        refresh_token=connection.refresh_token,
        account_email=connection.account_email,
        token_url=token_url,
    )


def _build_calendar_service(connection: GoogleConnection, timezone_name: str) -> GoogleCalendarService:
    client_id = _clean_setting(settings.google_oauth_client_id)
    client_secret = _clean_setting(settings.google_oauth_client_secret)
    token_url = _clean_setting(settings.google_oauth_token_url) or 'https://oauth2.googleapis.com/token'
    calendar_id = _clean_setting(settings.google_calendar_id) or 'primary'

    return GoogleCalendarService(
        client_id=client_id,
        client_secret=client_secret,
        refresh_token=connection.refresh_token,
        calendar_id=calendar_id,
        timezone=timezone_name,
        token_url=token_url,
    )


def _send_push_to_user(
    *,
    user_id: str,
    title: str,
    body: str,
    data: dict[str, str],
) -> None:
    device_tokens = list_active_device_tokens(user_id)
    if not device_tokens:
        return

    result = send_push_to_device_tokens(
        device_tokens=device_tokens,
        title=_compact_text(title, 120) or 'Manas AI update',
        body=_compact_text(body, 500) or 'You have a new update from Manas AI.',
        data={
            str(key): _compact_text(str(value), 240)
            for key, value in data.items()
            if str(key).strip()
        },
    )

    invalid_tokens = [str(item).strip() for item in result.get('invalid_tokens', []) if str(item).strip()]
    for invalid_token in invalid_tokens:
        try:
            revoke_device_token(user_id=user_id, device_token=invalid_token)
        except Exception:
            continue


def _send_sms_to_user(*, user_id: str, body: str) -> None:
    phone_number = get_active_user_phone_number(user_id)
    if not phone_number:
        return

    send_sms_to_phone_number(phone_number=phone_number, body=body)


def _build_chat_email(user_message: str, assistant_reply: str, user_timezone: str) -> tuple[str, str, str]:
    summary = _compact_text(assistant_reply, 220) or 'Realtime chat update.'
    payload = GmailAutoSummaryRequest(
        summary=summary,
        conversations_count=1,
        reminders_count=0,
        latest_conversation_title=_compact_text(user_message, 80) or 'Realtime Chat Update',
        latest_user_message=user_message,
        latest_assistant_reply=assistant_reply,
        user_timezone=_compact_text(user_timezone, 80) or 'Asia/Kolkata',
    )

    subject = build_personalized_email_subject(payload)
    text_body = build_personalized_email_body(payload)
    html_body = build_personalized_email_html(payload)

    return subject, text_body, html_body


def _build_reminder_email(reminders: list[dict[str, Any]], timezone_name: str) -> tuple[str, str, str]:
    scheduled = [item for item in reminders if str(item.get('status') or '').strip().lower() == 'scheduled']
    summary = _compact_text(
        f'Reminder sync update: {len(scheduled)} scheduled, {len(reminders)} total.',
        180,
    )

    lines: list[str] = []
    for index, reminder in enumerate(scheduled[:6], start=1):
        title = _compact_text(str(reminder.get('title') or 'Reminder'), 90)
        due_at = _compact_text(str(reminder.get('dueAt') or 'n/a'), 64)
        lines.append(f'{index}. {title} (due: {due_at})')

    if not lines:
        lines.append('No scheduled reminders in current snapshot.')

    assistant_reply = ' | '.join(lines) if lines else 'No scheduled reminders in current snapshot.'
    payload = GmailAutoSummaryRequest(
        summary=summary,
        conversations_count=0,
        reminders_count=len(reminders),
        latest_conversation_title='Reminder Sync Update',
        latest_user_message='Reminder sync update',
        latest_assistant_reply=assistant_reply,
        user_timezone=_compact_text(timezone_name, 80) or 'Asia/Kolkata',
    )

    subject = build_personalized_email_subject(payload)
    text_body = build_personalized_email_body(payload)
    html_body = build_personalized_email_html(payload)

    return subject, text_body, html_body


def dispatch_chat_write_connectors(
    *,
    user_id: str,
    user_message: str,
    assistant_reply: str,
    user_timezone: str = 'Asia/Kolkata',
) -> None:
    if not _should_dispatch_chat(user_message):
        return

    try:
        state = load_connector_runtime_state(user_id)
    except Exception:
        return

    if state.get('messages'):
        try:
            title = _compact_text(f"Message: {_compact_text(user_message, 64) or 'Latest conversation'}", 100)
            body = _compact_text(assistant_reply, 220) or 'You have a new conversation update.'
            _send_push_to_user(
                user_id=user_id,
                title=title,
                body=body,
                data={
                    'category': 'message',
                    'link': '/home',
                    'mode': 'text',
                },
            )
            sms_body = _compact_text(f"{title} - {body}", 460) or body
            _send_sms_to_user(user_id=user_id, body=sms_body)
        except Exception:
            pass

    if state.get('gmail'):
        try:
            connection = _load_google_connection(user_id)
            if connection:
                service = _build_gmail_service(connection)
                subject, text_body, html_body = _build_chat_email(user_message, assistant_reply, user_timezone)
                service.send_email(
                    to_email=connection.account_email,
                    subject=subject,
                    body=text_body,
                    html_body=html_body,
                )
        except Exception:
            pass


def dispatch_reminder_write_connectors(
    *,
    user_id: str,
    reminders: list[dict[str, Any]],
    timezone_name: str = 'Asia/Kolkata',
) -> None:
    try:
        state = load_connector_runtime_state(user_id)
    except Exception:
        return

    effective_timezone = _compact_text(timezone_name, 80) or 'Asia/Kolkata'

    if state.get('notifications'):
        try:
            scheduled_count = sum(
                1
                for reminder in reminders
                if str(reminder.get('status') or '').strip().lower() == 'scheduled'
            )
            body = (
                f'You now have {scheduled_count} scheduled reminder{"s" if scheduled_count != 1 else ""}.'
                if scheduled_count > 0
                else 'Your reminder schedule was updated.'
            )
            _send_push_to_user(
                user_id=user_id,
                title='Reminder updates from Manas AI',
                body=body,
                data={
                    'category': 'reminder',
                    'link': '/reminders',
                    'mode': 'notification',
                },
            )
            sms_body = _compact_text(f"Reminder updates: {body}", 460) or body
            _send_sms_to_user(user_id=user_id, body=sms_body)
        except Exception:
            pass

    if state.get('google-calendar'):
        try:
            connection = _load_google_connection(user_id)
            if connection:
                calendar_service = _build_calendar_service(connection, effective_timezone)
                scheduled = [
                    reminder
                    for reminder in reminders
                    if str(reminder.get('status') or '').strip().lower() == 'scheduled'
                    and str(reminder.get('dueAt') or '').strip()
                ]

                for reminder in scheduled[:6]:
                    calendar_service.upsert_reminder_event(
                        user_id=user_id,
                        reminder_id=str(reminder.get('id') or '').strip() or f"rm-{datetime.utcnow().timestamp()}",
                        title=_compact_text(str(reminder.get('title') or 'Reminder'), 120),
                        due_at=str(reminder.get('dueAt') or '').strip(),
                        description=_compact_text(str(reminder.get('description') or 'Synced from Manas AI reminders.'), 500),
                        timezone=effective_timezone,
                    )
        except Exception:
            pass

    if state.get('gmail'):
        try:
            connection = _load_google_connection(user_id)
            if connection:
                service = _build_gmail_service(connection)
                subject, text_body, html_body = _build_reminder_email(reminders, effective_timezone)
                service.send_email(
                    to_email=connection.account_email,
                    subject=subject,
                    body=text_body,
                    html_body=html_body,
                )
        except Exception:
            pass


def dispatch_due_reminder_alert(
    *,
    user_id: str,
    reminder_title: str,
    reminder_description: str,
    minutes_before: int,
) -> bool:
    try:
        state = load_connector_runtime_state(user_id)
    except Exception:
        return False

    if not state.get('notifications'):
        return False

    try:
        minutes = max(0, int(minutes_before))
    except Exception:
        minutes = 0

    try:
        _send_push_to_user(
            user_id=user_id,
            title=f'Manas Reminder: {_compact_text(reminder_title, 90) or "Reminder"}',
            body=(
                f'Reminder in {minutes} minute(s): {_compact_text(reminder_description, 200) or "No description"}'
                if minutes > 0
                else _compact_text(reminder_description, 220) or 'Your reminder is due now.'
            ),
            data={
                'category': 'reminder',
                'link': '/reminders',
                'mode': 'notification',
            },
        )
        return True
    except Exception:
        return False