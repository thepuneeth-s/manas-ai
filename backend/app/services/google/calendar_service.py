from __future__ import annotations

from datetime import datetime, timedelta
import hashlib
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from .oauth import exchange_refresh_token_for_access_token


def _parse_datetime(value: str, timezone: str) -> datetime:
    normalized = value.strip()
    if not normalized:
        raise ValueError('Datetime value cannot be empty.')

    try:
        parsed = datetime.fromisoformat(normalized.replace('Z', '+00:00'))
    except ValueError as exc:
        raise ValueError('Datetime must be ISO-8601 format.') from exc

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=ZoneInfo(timezone))

    return parsed


class GoogleCalendarService:
    def __init__(
        self,
        *,
        client_id: str,
        client_secret: str,
        refresh_token: str,
        calendar_id: str,
        timezone: str = 'Asia/Kolkata',
        token_url: str = 'https://oauth2.googleapis.com/token',
        timeout_seconds: float = 20.0,
    ) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.refresh_token = refresh_token
        self.calendar_id = calendar_id
        self.timezone = timezone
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

    def create_test_event(
        self,
        *,
        summary: str,
        description: str,
        start_at: str | None = None,
        end_at: str | None = None,
        timezone: str | None = None,
    ) -> dict[str, str]:
        access_token = self._build_access_token()

        effective_timezone = (timezone or self.timezone).strip() or 'Asia/Kolkata'
        now = datetime.now(ZoneInfo(effective_timezone))

        if start_at:
            start_dt = _parse_datetime(start_at, effective_timezone)
        else:
            start_dt = now + timedelta(minutes=10)

        if end_at:
            end_dt = _parse_datetime(end_at, effective_timezone)
        else:
            end_dt = start_dt + timedelta(minutes=30)

        if end_dt <= start_dt:
            raise ValueError('Calendar event end time must be later than start time.')

        payload = {
            'summary': summary.strip() or 'Manas AI Calendar Test Event',
            'description': description.strip() or 'This event was created by Manas AI connector test.',
            'start': {
                'dateTime': start_dt.isoformat(),
                'timeZone': effective_timezone,
            },
            'end': {
                'dateTime': end_dt.isoformat(),
                'timeZone': effective_timezone,
            },
        }

        try:
            response = httpx.post(
                f'https://www.googleapis.com/calendar/v3/calendars/{self.calendar_id}/events',
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Content-Type': 'application/json',
                },
                json=payload,
                timeout=self.timeout_seconds,
            )
        except httpx.HTTPError as exc:
            raise RuntimeError('Unable to connect to Google Calendar API.') from exc

        response_payload: dict[str, Any] = response.json() if response.content else {}

        if response.status_code not in {200, 201}:
            error_message = str(response_payload.get('error', {}).get('message') or '').strip()
            if error_message:
                raise RuntimeError(f'Calendar event creation failed: {error_message}')
            raise RuntimeError('Calendar event creation failed.')

        return {
            'id': str(response_payload.get('id') or ''),
            'htmlLink': str(response_payload.get('htmlLink') or ''),
            'status': str(response_payload.get('status') or ''),
        }

    def upsert_reminder_event(
        self,
        *,
        user_id: str,
        reminder_id: str,
        title: str,
        due_at: str,
        description: str,
        timezone: str | None = None,
    ) -> dict[str, str]:
        access_token = self._build_access_token()
        effective_timezone = (timezone or self.timezone).strip() or 'Asia/Kolkata'

        start_dt = _parse_datetime(due_at, effective_timezone)
        end_dt = start_dt + timedelta(minutes=30)

        stable_digest = hashlib.sha1(f'{user_id}:{reminder_id}'.encode('utf-8')).hexdigest()[:24]
        event_id = f'manas{stable_digest}'

        payload = {
            'id': event_id,
            'summary': title.strip() or 'Manas reminder',
            'description': description.strip() or 'Synced from Manas AI reminders.',
            'start': {
                'dateTime': start_dt.isoformat(),
                'timeZone': effective_timezone,
            },
            'end': {
                'dateTime': end_dt.isoformat(),
                'timeZone': effective_timezone,
            },
        }

        headers = {
            'Authorization': f'Bearer {access_token}',
            'Content-Type': 'application/json',
        }

        update_url = f'https://www.googleapis.com/calendar/v3/calendars/{self.calendar_id}/events/{event_id}'

        def perform_update() -> httpx.Response:
            return httpx.put(
                update_url,
                headers=headers,
                json=payload,
                timeout=self.timeout_seconds,
            )

        try:
            response = perform_update()
        except httpx.HTTPError as exc:
            raise RuntimeError('Unable to connect to Google Calendar API.') from exc

        # First sync for a deterministic event id can return 404 because the event does not exist yet.
        if response.status_code == 404:
            try:
                response = httpx.post(
                    f'https://www.googleapis.com/calendar/v3/calendars/{self.calendar_id}/events',
                    headers=headers,
                    json=payload,
                    timeout=self.timeout_seconds,
                )
            except httpx.HTTPError as exc:
                raise RuntimeError('Unable to connect to Google Calendar API.') from exc

        # If insert races with another request and the id already exists, retry update.
        if response.status_code == 409:
            try:
                response = perform_update()
            except httpx.HTTPError as exc:
                raise RuntimeError('Unable to connect to Google Calendar API.') from exc

        response_payload: dict[str, Any] = response.json() if response.content else {}
        if response.status_code not in {200, 201}:
            error_message = str(response_payload.get('error', {}).get('message') or '').strip()
            if error_message:
                raise RuntimeError(f'Calendar reminder sync failed: {error_message}')
            raise RuntimeError('Calendar reminder sync failed.')

        return {
            'id': str(response_payload.get('id') or event_id),
            'htmlLink': str(response_payload.get('htmlLink') or ''),
            'status': str(response_payload.get('status') or ''),
        }
