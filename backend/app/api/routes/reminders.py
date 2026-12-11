from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from threading import Lock
from typing import Literal, Optional

import httpx
from apscheduler.triggers.interval import IntervalTrigger
from fastapi import APIRouter, BackgroundTasks, Header, HTTPException
from pydantic import BaseModel, Field

from app.db.supabase import get_supabase_user_from_token
from app.services.connectors import dispatch_due_reminder_alert, dispatch_reminder_write_connectors
from app.services.reminders.scheduler import scheduler

router = APIRouter()

REMINDER_SCAN_JOB_ID = 'manas-reminder-due-scan'

_reminder_store: dict[str, dict[str, 'ReminderItem']] = defaultdict(dict)
_delivered_alert_keys: dict[str, dict[str, str]] = defaultdict(dict)
_store_lock = Lock()


def extract_bearer_token(authorization: Optional[str]) -> str:
    value = (authorization or '').strip()
    if not value.lower().startswith('bearer '):
        return ''

    return value[7:].strip()


def resolve_authenticated_user_id(authorization: Optional[str]) -> str:
    access_token = extract_bearer_token(authorization)
    if not access_token:
        raise HTTPException(status_code=401, detail='Authentication required. Please log in with Supabase.')

    try:
        user_payload = get_supabase_user_from_token(access_token)
        user_id = str(user_payload.get('id') or '').strip()
        if not user_id:
            raise HTTPException(status_code=401, detail='Invalid Supabase session token.')

        return user_id
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in {401, 403}:
            raise HTTPException(status_code=401, detail='Invalid or expired Supabase session token.') from exc

        raise HTTPException(status_code=502, detail='Unable to validate Supabase session.') from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail='Unable to validate Supabase session.') from exc


def compact_text(value: str, max_length: int) -> str:
    compact = ' '.join((value or '').strip().split())
    if len(compact) <= max_length:
        return compact

    return f"{compact[:max_length].rstrip()}..."


def parse_millis(value: str) -> float | None:
    normalized = (value or '').strip()
    if not normalized:
        return None

    try:
        return datetime.fromisoformat(normalized.replace('Z', '+00:00')).timestamp() * 1000
    except ValueError:
        return None


def build_alert_key(reminder: 'ReminderItem') -> str:
    return f'{reminder.dueAt}|{reminder.minutesBefore}|{reminder.status}'


def sort_reminders(items: list['ReminderItem']) -> list['ReminderItem']:
    def due_key(reminder: ReminderItem) -> float:
        due = parse_millis(reminder.dueAt)
        return due if due is not None else float('inf')

    return sorted(items, key=lambda reminder: (due_key(reminder), reminder.title.lower(), reminder.id))


def run_due_reminder_scan() -> None:
    with _store_lock:
        snapshot = {
            user_id: list(reminders.values())
            for user_id, reminders in _reminder_store.items()
        }
        delivered_snapshot = {
            user_id: dict(delivered)
            for user_id, delivered in _delivered_alert_keys.items()
        }

    now_ms = datetime.utcnow().timestamp() * 1000
    updates: dict[str, dict[str, str]] = defaultdict(dict)

    for user_id, reminders in snapshot.items():
        user_delivered = delivered_snapshot.get(user_id, {})

        for reminder in reminders:
            if reminder.status != 'scheduled':
                continue
            if 'push' not in reminder.notificationChannels:
                continue

            due_ms = parse_millis(reminder.dueAt)
            if due_ms is None:
                continue

            alert_trigger_ms = due_ms - max(0, reminder.minutesBefore) * 60_000
            alert_key = build_alert_key(reminder)
            if now_ms < alert_trigger_ms or user_delivered.get(reminder.id) == alert_key:
                continue

            sent = dispatch_due_reminder_alert(
                user_id=user_id,
                reminder_title=reminder.title,
                reminder_description=reminder.description,
                minutes_before=reminder.minutesBefore,
            )
            if sent:
                updates[user_id][reminder.id] = alert_key

    if not updates:
        return

    with _store_lock:
        for user_id, reminder_keys in updates.items():
            delivered = _delivered_alert_keys[user_id]
            for reminder_id, alert_key in reminder_keys.items():
                delivered[reminder_id] = alert_key


def start_reminder_scheduler() -> None:
    if scheduler.get_job(REMINDER_SCAN_JOB_ID):
        return

    if not scheduler.running:
        scheduler.start()

    scheduler.add_job(
        run_due_reminder_scan,
        trigger=IntervalTrigger(seconds=30),
        id=REMINDER_SCAN_JOB_ID,
        replace_existing=True,
        max_instances=1,
        coalesce=True,
    )


def stop_reminder_scheduler() -> None:
    job = scheduler.get_job(REMINDER_SCAN_JOB_ID)
    if job:
        job.remove()

    if scheduler.running and not scheduler.get_jobs():
        scheduler.shutdown(wait=False)


class ReminderItem(BaseModel):
    id: str
    title: str
    description: str = ''
    dueAt: str
    priority: Literal['low', 'medium', 'high'] = 'medium'
    repeat: Literal['none', 'daily', 'weekly', 'monthly'] = 'none'
    status: Literal['scheduled', 'completed'] = 'scheduled'
    source: Literal['manual', 'ai-scheduled'] = 'manual'
    topicTags: list[str] = Field(default_factory=list)
    notificationChannels: list[Literal['in-app', 'push', 'email']] = Field(default_factory=lambda: ['in-app'])
    minutesBefore: int = 15
    smartSchedule: bool = False
    conversationSnippet: Optional[str] = None
    createdAt: str = ''


class ReminderSyncRequest(BaseModel):
    reminders: list[ReminderItem] = Field(default_factory=list)
    timezone: str = 'Asia/Kolkata'


def normalize_reminder(item: ReminderItem) -> ReminderItem:
    return ReminderItem(
        id=compact_text(item.id, 96),
        title=compact_text(item.title, 180) or 'Reminder',
        description=compact_text(item.description, 1000),
        dueAt=(item.dueAt or '').strip(),
        priority=item.priority,
        repeat=item.repeat,
        status=item.status,
        source=item.source,
        topicTags=[compact_text(tag, 40) for tag in item.topicTags if compact_text(tag, 40)][:12],
        notificationChannels=[
            channel
            for channel in item.notificationChannels
            if channel in {'in-app', 'push', 'email'}
        ]
        or ['in-app'],
        minutesBefore=max(0, min(7 * 24 * 60, int(item.minutesBefore))),
        smartSchedule=bool(item.smartSchedule),
        conversationSnippet=compact_text(item.conversationSnippet or '', 600) if item.conversationSnippet else None,
        createdAt=compact_text(item.createdAt, 80) or datetime.utcnow().isoformat(),
    )


def _sync_reminders(
    payload: ReminderSyncRequest,
    background_tasks: BackgroundTasks,
    authorization: Optional[str],
) -> list[ReminderItem]:
    user_id = resolve_authenticated_user_id(authorization)
    normalized_items: list[ReminderItem] = []

    for item in payload.reminders[:400]:
        normalized = normalize_reminder(item)
        if not normalized.id.strip() or not normalized.dueAt.strip():
            continue
        normalized_items.append(normalized)

    next_user_store = {item.id: item for item in normalized_items}

    with _store_lock:
        previous_alerts = dict(_delivered_alert_keys.get(user_id, {}))
        _reminder_store[user_id] = next_user_store

        next_alerts: dict[str, str] = {}
        for item in normalized_items:
            alert_key = build_alert_key(item)
            if previous_alerts.get(item.id) == alert_key:
                next_alerts[item.id] = alert_key

        _delivered_alert_keys[user_id] = next_alerts

    reminder_payload = [item.model_dump() for item in normalized_items]
    background_tasks.add_task(
        dispatch_reminder_write_connectors,
        user_id=user_id,
        reminders=reminder_payload,
        timezone_name=payload.timezone,
    )

    return sort_reminders(normalized_items)


@router.get('/', response_model=list[ReminderItem])
def list_reminders(authorization: Optional[str] = Header(default=None)) -> list[ReminderItem]:
    user_id = resolve_authenticated_user_id(authorization)

    with _store_lock:
        reminders = list(_reminder_store.get(user_id, {}).values())

    return sort_reminders(reminders)


@router.post('/', response_model=list[ReminderItem])
def sync_reminders_root(
    payload: ReminderSyncRequest,
    background_tasks: BackgroundTasks,
    authorization: Optional[str] = Header(default=None),
) -> list[ReminderItem]:
    return _sync_reminders(payload, background_tasks, authorization)


@router.post('/sync', response_model=list[ReminderItem])
def sync_reminders(
    payload: ReminderSyncRequest,
    background_tasks: BackgroundTasks,
    authorization: Optional[str] = Header(default=None),
) -> list[ReminderItem]:
    return _sync_reminders(payload, background_tasks, authorization)
