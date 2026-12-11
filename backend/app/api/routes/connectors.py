from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from html import escape
import re
from threading import Lock
import secrets
from typing import Optional
from urllib.parse import parse_qsl, quote_plus, unquote_plus, urlencode, urljoin, urlparse, urlunparse

import httpx
from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.config import settings
from app.core.connector_crypto import decrypt_connector_secret, encrypt_connector_secret
from app.db.connector_device_tokens import list_active_device_tokens, revoke_device_token, upsert_device_token
from app.db.connector_state import load_connector_runtime_state, upsert_connector_runtime_state
from app.db.connector_sms_numbers import (
    get_active_user_phone_number,
    revoke_user_phone_number,
    upsert_user_phone_number,
)
from app.db.connector_tokens import (
    load_google_connector_token,
    revoke_google_connector_token,
    upsert_google_connector_token,
)
from app.db.supabase import get_supabase_user_from_token
from app.services.google import GoogleCalendarService, GmailService
from app.services.google.oauth import exchange_authorization_code_for_tokens, fetch_google_user_email
from app.services.notifications import send_push_to_device_tokens

router = APIRouter()


OAUTH_STATE_TTL_SECONDS = 10 * 60
GOOGLE_SCOPE_GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send'
GOOGLE_SCOPE_CALENDAR_EVENTS = 'https://www.googleapis.com/auth/calendar.events'
GOOGLE_SCOPE_OPENID = 'openid'
GOOGLE_SCOPE_EMAIL = 'email'
GOOGLE_SCOPE_PROFILE = 'profile'


@dataclass
class OAuthStateRecord:
    user_id: str
    connector: str
    return_to: str
    created_at: datetime
_oauth_state_store: dict[str, OAuthStateRecord] = {}
_oauth_state_lock = Lock()


class GmailTestRequest(BaseModel):
    to_email: EmailStr
    subject: str = 'Manas AI Gmail connector test'
    body: str = 'This is a Gmail connector test email sent by Manas AI.'


class GmailTestResponse(BaseModel):
    id: str
    threadId: str
    to_email: EmailStr
    sent_at: str


class CalendarTestRequest(BaseModel):
    summary: str = 'Manas AI Calendar connector test event'
    description: str = 'This event validates Google Calendar connector integration.'
    start_at: Optional[str] = None
    end_at: Optional[str] = None
    timezone: Optional[str] = None


class CalendarTestResponse(BaseModel):
    id: str
    status: str
    html_link: str
    timezone: str


class GoogleConnectorStatusResponse(BaseModel):
    connected: bool
    account_email: Optional[str] = None
    scopes: list[str] = Field(default_factory=list)
    needs_reconnect: bool = False


class GoogleOAuthStartResponse(BaseModel):
    auth_url: str


class GmailAutoSummaryRequest(BaseModel):
    summary: str
    conversations_count: int = 0
    reminders_count: int = 0
    latest_conversation_title: str = ''
    latest_user_message: str = ''
    latest_assistant_reply: str = ''
    user_timezone: str = 'Asia/Kolkata'


class ReminderSyncInput(BaseModel):
    id: str
    title: str
    due_at: str
    description: Optional[str] = None


class CalendarSyncRemindersRequest(BaseModel):
    reminders: list[ReminderSyncInput] = Field(default_factory=list)
    timezone: Optional[str] = None


class CalendarSyncRemindersResponse(BaseModel):
    synced_count: int
    event_ids: list[str] = Field(default_factory=list)


class NotificationDeviceRegisterRequest(BaseModel):
    device_token: str = Field(min_length=16, max_length=4096)
    device_platform: str = Field(default='web', max_length=32)
    timezone: Optional[str] = Field(default=None, max_length=80)
    user_agent: Optional[str] = Field(default=None, max_length=512)
    device_label: Optional[str] = Field(default=None, max_length=120)


class NotificationDeviceUnregisterRequest(BaseModel):
    device_token: str = Field(min_length=16, max_length=4096)


class NotificationPushRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=500)
    data: dict[str, str] = Field(default_factory=dict)


class NotificationPushResponse(BaseModel):
    sent_count: int
    failed_count: int
    invalidated_tokens: int = 0


class MessagePhoneRegisterRequest(BaseModel):
    phone_number: str = Field(min_length=8, max_length=32)


class MessagePhoneResponse(BaseModel):
    configured: bool = False
    masked_phone_number: Optional[str] = None


class ConnectorRuntimeStateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    notifications: bool = False
    messages: bool = False
    gmail: bool = False
    google_calendar: bool = Field(default=False, alias='google-calendar')


class ConnectorRuntimeStateResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    notifications: bool = False
    messages: bool = False
    gmail: bool = False
    google_calendar: bool = Field(default=False, alias='google-calendar')


def clean_setting(value: str) -> str:
    return value.strip().strip("'").strip('"')


_E164_PHONE_RE = re.compile(r'^\+[1-9]\d{7,14}$')


def normalize_phone_number(value: str) -> str:
    compact = re.sub(r'[^\d+]', '', (value or '').strip())
    if compact.startswith('00'):
        compact = f"+{compact[2:]}"

    if not compact.startswith('+'):
        raise HTTPException(
            status_code=400,
            detail='Phone number must include country code in E.164 format (example: +15551234567).',
        )

    if not _E164_PHONE_RE.match(compact):
        raise HTTPException(
            status_code=400,
            detail='Phone number must be a valid E.164 value like +15551234567.',
        )

    return compact


def mask_phone_number(value: str) -> str:
    digits = re.sub(r'\D', '', value or '')
    if not digits:
        return ''

    visible = digits[-4:] if len(digits) > 4 else digits
    masked = '*' * max(0, len(digits) - len(visible))
    return f"+{masked}{visible}"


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


def require_google_oauth_settings() -> None:
    required = {
        'GOOGLE_OAUTH_CLIENT_ID': clean_setting(settings.google_oauth_client_id),
        'GOOGLE_OAUTH_CLIENT_SECRET': clean_setting(settings.google_oauth_client_secret),
        'GOOGLE_OAUTH_REDIRECT_URI': clean_setting(settings.google_oauth_redirect_uri),
    }

    missing = [key for key, value in required.items() if not value]
    if missing:
        raise HTTPException(
            status_code=503,
            detail=f"Missing Google connector configuration: {', '.join(missing)}",
        )


def append_query_params(url: str, params: dict[str, str]) -> str:
    parsed = urlparse(url)
    existing = dict(parse_qsl(parsed.query, keep_blank_values=True))
    existing.update(params)

    return urlunparse(
        (
            parsed.scheme,
            parsed.netloc,
            parsed.path,
            parsed.params,
            urlencode(existing),
            parsed.fragment,
        )
    )


def resolve_frontend_redirect_url(return_to: str) -> str:
    fallback = clean_setting(settings.google_oauth_frontend_redirect_url) or 'http://localhost:3010/customize'
    normalized_return_to = return_to.strip() or '/customize'

    if normalized_return_to.startswith('http://') or normalized_return_to.startswith('https://'):
        return normalized_return_to

    parsed_fallback = urlparse(fallback)
    base_origin = f'{parsed_fallback.scheme}://{parsed_fallback.netloc}' if parsed_fallback.scheme and parsed_fallback.netloc else 'http://localhost:3010'
    return urljoin(base_origin, normalized_return_to if normalized_return_to.startswith('/') else f'/{normalized_return_to}')


def compact_text(value: str, max_length: int) -> str:
    compact = ' '.join((value or '').strip().split())
    if len(compact) <= max_length:
        return compact

    return f"{compact[:max_length].rstrip()}..."


def extract_context_text(payload: GmailAutoSummaryRequest) -> str:
    return ' '.join(
        part.strip()
        for part in [
            payload.latest_user_message,
            payload.latest_assistant_reply,
            payload.latest_conversation_title,
            payload.summary,
        ]
        if part and part.strip()
    )


def extract_keywords(text: str, max_keywords: int = 3) -> list[str]:
    stopwords = {
        'about', 'after', 'again', 'also', 'and', 'are', 'been', 'before', 'but', 'can', 'chat',
        'conversations', 'could', 'from', 'guidance', 'have', 'into', 'just', 'latest', 'like',
        'more', 'need', 'notes', 'please', 'prepare', 'reminder', 'reminders', 'should',
        'summary', 'tell', 'that', 'them', 'this', 'time', 'today', 'tomorrow', 'tracked',
        'want', 'with', 'your',
    }

    tokens = re.findall(r'[a-zA-Z][a-zA-Z0-9]{2,}', text.lower())
    keywords: list[str] = []

    for token in tokens:
        if token in stopwords:
            continue
        if token in keywords:
            continue

        keywords.append(token)
        if len(keywords) >= max_keywords:
            break

    return keywords


def build_topic_label(payload: GmailAutoSummaryRequest) -> str:
    if payload.latest_conversation_title.strip():
        return compact_text(payload.latest_conversation_title, 58)

    keywords = extract_keywords(extract_context_text(payload), max_keywords=2)
    if keywords:
        return ' '.join(word.capitalize() for word in keywords)

    return 'Your Current Focus'


def infer_guidance_category(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()

    if any(token in context for token in ['birthday', 'bday', 'anniversary', 'wedding', 'engagement', 'graduation', 'party', 'celebrate', 'celebration', 'surprise', 'farewell']):
        return 'celebration'
    if any(token in context for token in ['trip', 'travel', 'journey', 'itinerary', 'hotel', 'flight', 'tour', 'vacation', 'solo', 'kerala']):
        return 'travel'
    if any(token in context for token in ['exam', 'study', 'revision', 'test', 'quiz']):
        return 'study'
    if any(token in context for token in ['budget', 'save', 'saving', 'savings', 'expense', 'spend', 'spending', 'invest', 'investment', 'loan', 'debt', 'emi']):
        return 'finance'
    if any(token in context for token in ['interview', 'mock interview', 'hr round', 'technical round']):
        return 'interview'
    if any(token in context for token in ['career', 'placement', 'job', 'resume', 'portfolio', 'internship', 'upskill']):
        return 'career'
    if any(token in context for token in ['project', 'deadline', 'submission', 'milestone']):
        return 'project'
    if any(token in context for token in ['health', 'workout', 'sleep', 'diet', 'medicine']):
        return 'health'

    return 'general'


def infer_emotion_tone(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()

    if any(token in context for token in ['birthday', 'bday', 'anniversary', 'wedding', 'engagement', 'graduation', 'party', 'celebrate', 'celebration', 'congrats', 'congratulations', 'surprise']):
        return 'celebratory'
    if any(token in context for token in ['sad', 'down', 'depressed', 'heartbroken', 'grief', 'loss', 'passed away', 'funeral', 'breakup', 'lonely']):
        return 'supportive'
    if any(token in context for token in ['anxious', 'anxiety', 'stress', 'overwhelmed', 'panic', 'nervous']):
        return 'calm'
    if any(token in context for token in ['urgent', 'asap', 'immediately', 'right away', 'emergency']):
        return 'urgent'

    return 'neutral'


def infer_destination_label(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()
    known_places = [
        'kerala', 'goa', 'manali', 'mumbai', 'delhi', 'bangalore', 'chennai', 'hyderabad',
        'ooty', 'pondicherry', 'coorg', 'mysore', 'jaipur', 'kolkata',
    ]

    for place in known_places:
        if place in context:
            return place.title()

    keywords = extract_keywords(context, max_keywords=1)
    if keywords:
        return keywords[0].title()

    return 'Your Destination'


def infer_celebration_type(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()

    if 'birthday' in context or 'bday' in context:
        return 'Birthday'
    if 'anniversary' in context:
        return 'Anniversary'
    if 'wedding' in context:
        return 'Wedding'
    if 'engagement' in context:
        return 'Engagement'
    if 'graduation' in context:
        return 'Graduation'
    if 'farewell' in context:
        return 'Farewell'

    return 'Celebration'


def build_celebration_wish(payload: GmailAutoSummaryRequest) -> str:
    celebration = infer_celebration_type(payload)

    if celebration == 'Birthday':
        return 'Happy Birthday! Wishing you a day filled with love, laughter, and unforgettable moments.'
    if celebration == 'Anniversary':
        return 'Happy Anniversary! Wishing you both more love, laughter, and beautiful memories together.'
    if celebration == 'Wedding':
        return 'Congratulations on your wedding! Wishing you a joyful celebration and a lifetime of happiness.'
    if celebration == 'Engagement':
        return 'Congratulations on your engagement! Wishing you a magical celebration and a joyful journey ahead.'
    if celebration == 'Graduation':
        return 'Congratulations on your graduation! Wishing you pride, joy, and exciting new beginnings.'
    if celebration == 'Farewell':
        return 'Wishing you the very best ahead. May your farewell be full of warmth and gratitude.'

    return 'Wishing you a joyful celebration filled with warmth, smiles, and great memories.'


def infer_time_hint(payload: GmailAutoSummaryRequest) -> str:
    text = f"{payload.latest_user_message} {payload.latest_conversation_title}".lower()
    direct_time_match = re.search(r'\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b', text)
    if direct_time_match:
        hour = direct_time_match.group(1)
        minute = direct_time_match.group(2)
        am_pm = direct_time_match.group(3).upper()
        return f"{hour}:{minute or '00'} {am_pm}"

    oclock_match = re.search(r"\b(\d{1,2})\s*o'?clock\b", text)
    if oclock_match:
        return f"{oclock_match.group(1)}:00"

    if 'tomorrow' in text:
        return 'tomorrow'
    if 'today' in text or 'tonight' in text:
        return 'today'

    return ''


def build_contextual_guidance_summary(payload: GmailAutoSummaryRequest) -> str:
    category = infer_guidance_category(payload)
    destination = infer_destination_label(payload)
    time_hint = infer_time_hint(payload)
    tone = infer_emotion_tone(payload)

    tone_suffix = ''
    if tone == 'supportive':
        tone_suffix = ' The tone stays gentle, supportive, and human.'
    elif tone == 'calm':
        tone_suffix = ' The steps are paced to reduce stress and keep things calm.'
    elif tone == 'urgent':
        tone_suffix = ' The plan keeps the next actions short and time-sensitive.'

    if category == 'travel':
        time_phrase = f" around {time_hint}" if time_hint and time_hint not in {'today', 'tomorrow'} else (f" {time_hint}" if time_hint else '')
        return (
            f"You asked for a practical {destination} travel plan{time_phrase}. "
            'This guidance focuses on transport readiness, stay options, places to visit, safety check-ins, and budget control for a smooth solo trip.'
            f'{tone_suffix}'
        )

    if category == 'celebration':
        celebration = infer_celebration_type(payload)
        wish_time = time_hint if time_hint and time_hint not in {'today', 'tomorrow'} else '12:00 AM'
        return (
            f"You asked for a {celebration.lower()} wish and celebration plan. "
            f'This guidance covers a warm wish draft, cafe + activity ideas, and a reminder set for {wish_time}. '
            f'{tone_suffix}'
        )

    if category == 'study':
        return (
            'You asked for preparation guidance. This plan focuses on high-impact revision, active recall, timed practice, and short review loops so outcomes improve quickly.'
            f'{tone_suffix}'
        )

    if category == 'project':
        return (
            'You asked for execution guidance. This plan converts your discussion into milestones, risk-first execution, and delivery checkpoints.'
            f'{tone_suffix}'
        )

    if category == 'interview':
        return (
            'You asked for interview support. This plan emphasizes role-focused preparation, story frameworks, and daily practice blocks.'
            f'{tone_suffix}'
        )

    if category == 'career':
        return (
            'You asked for career growth support. This plan focuses on role alignment, skill roadmap, portfolio visibility, and weekly execution milestones.'
            f'{tone_suffix}'
        )

    if category == 'finance':
        return (
            'You asked for money management support. This plan prioritizes spending control, savings automation, and practical weekly finance habits.'
            f'{tone_suffix}'
        )

    if category == 'health':
        return (
            'You asked for personal routine support. This plan keeps habits measurable with reminders, consistency blocks, and recovery checkpoints.'
            f'{tone_suffix}'
        )

    return (
        'You asked for actionable guidance. This plan translates your latest conversation into clear next actions, follow-up steps, and relevant resources.'
        f'{tone_suffix}'
    )


def build_context_resource_links(payload: GmailAutoSummaryRequest) -> list[tuple[str, str]]:
    category = infer_guidance_category(payload)
    destination = infer_destination_label(payload)
    context = extract_context_text(payload)

    if category == 'travel':
        destination_query = quote_plus(destination)
        return [
            ('Top Places Map', f'https://www.google.com/maps/search/?api=1&query={quote_plus(f"best places to visit in {destination}")}'),
            ('Hotels and Stays', f'https://www.google.com/search?q={quote_plus(f"best hotels in {destination}")}'),
            ('Solo Itinerary Video', f'https://www.youtube.com/results?search_query={quote_plus(f"{destination} solo travel itinerary")}'),
            ('Local Food Guide', f'https://www.youtube.com/results?search_query={quote_plus(f"must try food in {destination}")}'),
            ('Local Transport Tips', f'https://www.google.com/search?q={quote_plus(f"local transport in {destination}")}'),
            ('Official Tourism', f'https://www.google.com/search?q={destination_query}+tourism+official'),
        ]

    if category == 'study':
        subject = infer_study_subject(payload)
        subject_query = quote_plus(f'{subject} exam preparation')
        return [
            ('Active Recall Method', f'https://www.youtube.com/results?search_query={quote_plus("active recall study method")}'),
            ('Pomodoro For Students', f'https://www.youtube.com/results?search_query={quote_plus("pomodoro technique for students")}'),
            ('Spaced Repetition', f'https://www.youtube.com/results?search_query={quote_plus("spaced repetition exam preparation")}'),
            ('Subject Video Playlist', f'https://www.youtube.com/results?search_query={subject_query}'),
            ('Past Paper Strategy', f'https://www.youtube.com/results?search_query={quote_plus("how to solve exam past papers effectively")}'),
        ]

    if category == 'project':
        return [
            ('Milestone Planning', f'https://www.youtube.com/results?search_query={quote_plus("project planning with milestones")}'),
            ('Task Breakdown Guide', f'https://www.youtube.com/results?search_query={quote_plus("how to break down project tasks")}'),
            ('Delivery Checklist', f'https://www.google.com/search?q={quote_plus("project delivery checklist template")}'),
        ]

    if category == 'interview':
        return [
            ('Interview Roadmap', f'https://www.youtube.com/results?search_query={quote_plus("interview preparation roadmap")}'),
            ('Behavioral Answers', f'https://www.youtube.com/results?search_query={quote_plus("behavioral interview answer framework")}'),
            ('Role Question Bank', f'https://www.google.com/search?q={quote_plus("common interview questions and answers")}'),
        ]

    if category == 'career':
        return [
            ('Career Roadmap', f'https://www.youtube.com/results?search_query={quote_plus("career roadmap for software students")}'),
            ('Portfolio Improvement', f'https://www.youtube.com/results?search_query={quote_plus("developer portfolio improvement tips")}'),
            ('Resume Optimization', f'https://www.youtube.com/results?search_query={quote_plus("resume optimization for tech roles")}'),
            ('LinkedIn Positioning', f'https://www.youtube.com/results?search_query={quote_plus("linkedin profile optimization for jobs")}'),
        ]

    if category == 'finance':
        return [
            ('Budget Setup Guide', f'https://www.youtube.com/results?search_query={quote_plus("monthly budgeting for beginners")}'),
            ('Savings System', f'https://www.youtube.com/results?search_query={quote_plus("automatic savings strategy")}'),
            ('Expense Tracking', f'https://www.youtube.com/results?search_query={quote_plus("expense tracking method")}'),
            ('Debt Reduction Plan', f'https://www.youtube.com/results?search_query={quote_plus("debt payoff strategy avalanche snowball")}'),
        ]

    if category == 'celebration':
        celebration = infer_celebration_type(payload)
        time_hint = infer_time_hint(payload)
        return [
            ('Wish Ideas', f'https://www.youtube.com/results?search_query={quote_plus(f"{celebration} wish ideas")}'),
            ('Cake and Cafe Ideas', f'https://www.google.com/search?q={quote_plus(f"best cafes for {celebration.lower()} celebration")}'),
            ('Places to Visit', f'https://www.google.com/search?q={quote_plus(f"fun places to celebrate {celebration.lower()}")}'),
            ('Gift Ideas', f'https://www.youtube.com/results?search_query={quote_plus(f"{celebration} celebration ideas")}'),
            ('Calendar Alert Time', f'https://www.google.com/search?q={quote_plus(time_hint or "12:00 AM reminder")}'),
        ]

    topic_keywords = extract_keywords(context, max_keywords=2)
    base = ' '.join(topic_keywords) if topic_keywords else 'productivity planning'
    return [
        ('Starter Guide', f'https://www.youtube.com/results?search_query={quote_plus(f"{base} starter guide")}'),
        ('Best Practices', f'https://www.youtube.com/results?search_query={quote_plus(f"{base} best practices")}'),
        ('Quick Walkthrough', f'https://www.youtube.com/results?search_query={quote_plus(f"{base} quick walkthrough")}'),
    ]


def build_notes_and_tools(payload: GmailAutoSummaryRequest) -> list[str]:
    category = infer_guidance_category(payload)

    if category == 'travel':
        return [
            'Google Maps offline areas and pinned places for no-network navigation.',
            'Hotel shortlisting with cancellation-friendly options and check-in notes.',
            'Shared trip plan with one trusted contact plus emergency numbers.',
            'Simple expense tracker for food, transport, and stay budget control.',
        ]

    if category == 'study':
        return [
            'Notion or Obsidian for structured revision notes and weak-topic tracking.',
            'Google Calendar blocks for deep-focus sessions and revision windows.',
            'Pomodoro timer (25/5) for attention control and consistency.',
            'Flashcards (Anki/Quizlet) for active recall practice.',
        ]

    if category == 'project':
        return [
            'Kanban board for milestone visibility and execution flow.',
            'Calendar deadlines with pre-deadline buffer reminders.',
            'Risk log for blockers, owners, and mitigation deadlines.',
            'Release checklist covering QA, docs, and handoff.',
        ]

    if category == 'interview':
        return [
            'Question bank tracker by topic and confidence score.',
            'Mock interview recordings for feedback and iteration.',
            'Resume bullets aligned with role expectations.',
            'Daily 45-minute practice blocks with recap notes.',
        ]

    if category == 'career':
        return [
            'Role-targeted skill matrix with gap analysis.',
            'Portfolio/project tracker with measurable outcomes.',
            'Weekly networking and application cadence tracker.',
            'Resume + LinkedIn versioning sheet for different roles.',
        ]

    if category == 'finance':
        return [
            'Zero-based budget sheet with fixed and variable buckets.',
            'Automated savings transfer aligned with salary date.',
            'Weekly expense audit with top three leak categories.',
            'Debt tracker by principal, interest, and payoff order.',
        ]

    if category == 'celebration':
        return [
            'Warm wish draft for the celebration with a human tone.',
            'Cafe shortlist and nearby places for memorable celebration planning.',
            'Calendar reminder at the exact wish time so you do not miss it.',
            'Backup reminder 15 minutes earlier so you can prepare in time.',
        ]

    return [
        'Notion or Obsidian for structured planning notes.',
        'Google Calendar blocks for deep-focus sessions.',
        'Pomodoro timer (25/5) for attention control.',
        'Reminder checklists to keep tasks actionable.',
    ]


def build_guidance_steps(payload: GmailAutoSummaryRequest) -> tuple[list[str], list[str]]:
    category = infer_guidance_category(payload)
    destination = infer_destination_label(payload)
    time_hint = infer_time_hint(payload)

    if category == 'travel':
        departure_line = f'Confirm departure timeline for {time_hint} and keep tickets, ID, and payment options ready.' if time_hint else 'Confirm departure timeline and keep tickets, ID, and payment options ready.'
        next_steps = [
            departure_line,
            f'Finalize stay options in {destination} and shortlist 2 backup accommodations.',
            f'Create a day-one route in {destination} with 3 must-visit places and food stops.',
        ]
        follow_up = [
            'Set reminder checkpoints for transport, check-in, and return timeline.',
            'Share your live location/trip plan with one trusted contact for safety.',
            'Track expenses live so your travel budget stays under control.',
        ]
        return next_steps, follow_up

    if category == 'study':
        next_steps = [
            'Create a 90-minute focused revision sprint for the highest-weight topics first.',
            'Use active recall: close notes and write what you remember before checking answers.',
            'Practice 8-15 exam-style questions and mark weak areas immediately.',
        ]
        follow_up = [
            'Build a short one-page formula/concept sheet for quick morning revision.',
            'Schedule two timed practice blocks with 10-minute breaks in between.',
            'Sleep on time so recall and focus stay high during the exam window.',
        ]
        return next_steps, follow_up

    if category == 'project':
        next_steps = [
            'Split the deliverable into 3 must-finish milestones and assign deadlines today.',
            'Start with the highest-risk task first to reduce deadline pressure.',
            'Reserve a final quality-review block before submission.',
        ]
        follow_up = [
            'Prepare a checklist for testing, documentation, and final packaging.',
            'Draft a concise progress update for stakeholders or teammates.',
            'Lock a buffer window for unexpected fixes before handoff.',
        ]
        return next_steps, follow_up

    if category == 'interview':
        next_steps = [
            'Map the role requirements to your strongest experience examples.',
            'Prepare concise STAR stories for 3 core behavioral questions.',
            'Run a timed mock interview and refine answers for clarity.',
        ]
        follow_up = [
            'Review weak answers and rewrite them with stronger outcomes.',
            'Practice top technical topics likely for the role.',
            'Prepare questions to ask the interviewer about team and impact.',
        ]
        return next_steps, follow_up

    if category == 'career':
        next_steps = [
            'Pick one target role and lock the top 5 required skills this week.',
            'Update one portfolio/case-study project with measurable results.',
            'Send 5 targeted applications or outreach messages with tailored resume.',
        ]
        follow_up = [
            'Review callback/interview response rates and improve weak sections.',
            'Add one new proof-of-work artifact to portfolio by weekend.',
            'Schedule one mock interview or peer review for accountability.',
        ]
        return next_steps, follow_up

    if category == 'finance':
        next_steps = [
            'Set a weekly spending cap and track all non-essential expenses today.',
            'Automate a fixed savings transfer so money moves before spending starts.',
            'List high-interest liabilities and define a realistic payoff order.',
        ]
        follow_up = [
            'Review spending variance at end of week and tighten top leak categories.',
            'Increase savings rate by a small fixed increment if target is met.',
            'Prepare next month budget with one risk buffer for unexpected costs.',
        ]
        return next_steps, follow_up

    if category == 'celebration':
        celebration = infer_celebration_type(payload)
        time_hint = infer_time_hint(payload)
        next_steps = [
            f'Prepare a warm {celebration.lower()} wish message and save it for sending.',
            f'Shortlist 2 cafes or places for the celebration that match the mood.',
            f'Set a calendar alert for {time_hint or "12:00 AM"} so you remember the wish on time.',
        ]
        follow_up = [
            'Keep one backup wish draft if the message needs to sound more personal.',
            'Add a second alert 15 minutes earlier so you do not miss the original reminder.',
            f'Use the wish tone: {build_celebration_wish(payload)}',
        ]
        return next_steps, follow_up

    next_steps = [
        'Pick one priority goal and commit to a focused 60-90 minute deep-work block.',
        'Write 3 concrete tasks and complete at least one before checking messages.',
        'Capture important ideas in a single note to avoid losing context.',
    ]
    follow_up = [
        'Review progress at the end of the day and carry forward only top priorities.',
        'Keep reminders time-bound and specific so they are actionable.',
        'Use short breaks to maintain attention and avoid burnout.',
    ]
    return next_steps, follow_up


def infer_study_subject(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()

    subject_keywords = [
        ('dbms', 'DBMS'),
        ('database', 'DBMS'),
        ('sql', 'DBMS'),
        ('python', 'Python'),
        ('java', 'Java'),
        ('javascript', 'JavaScript'),
        ('dsa', 'DSA'),
        ('algorithms', 'Algorithms'),
        ('math', 'Mathematics'),
        ('physics', 'Physics'),
        ('chemistry', 'Chemistry'),
        ('biology', 'Biology'),
    ]

    for key, label in subject_keywords:
        if key in context:
            return label

    return 'Your Subject'


def infer_days_until_event(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()
    days_match = re.search(r'\b(\d{1,2})\s*days?\b', context)
    if days_match:
        return f"{days_match.group(1)} days"

    if 'tomorrow' in context:
        return '1 day'

    return 'This week'


def infer_sleep_hours(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()
    match = re.search(r'\b(\d(?:\.\d)?)\s*(?:h|hr|hrs|hour|hours)\b', context)
    if match:
        return f"{match.group(1)}h"

    return '6.5h'


def infer_weak_topics(payload: GmailAutoSummaryRequest) -> list[str]:
    context = extract_context_text(payload)
    lower_context = context.lower()
    match = re.search(r'weak\s+in\s+([^\.;\n]+)', lower_context)
    if match:
        raw = match.group(1)
        parts = [part.strip() for part in re.split(r',|and|&', raw) if part.strip()]
        cleaned = [compact_text(part.title(), 32) for part in parts if part]
        if cleaned:
            return cleaned[:4]

    category = infer_guidance_category(payload)
    if category == 'study':
        return ['Core Concepts', 'Problem Solving', 'Revision']

    return ['Priority Topic 1', 'Priority Topic 2', 'Priority Topic 3']


def infer_career_focus(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()
    role_keywords = [
        ('frontend', 'Frontend Developer'),
        ('backend', 'Backend Developer'),
        ('full stack', 'Full Stack Developer'),
        ('data analyst', 'Data Analyst'),
        ('product manager', 'Product Manager'),
        ('ui ux', 'UI/UX Designer'),
        ('ai engineer', 'AI Engineer'),
    ]

    for key, label in role_keywords:
        if key in context:
            return label

    return 'Target Role'


def infer_finance_target(payload: GmailAutoSummaryRequest) -> str:
    context = extract_context_text(payload).lower()
    savings_match = re.search(r'\bsave\s+(\d{3,7})\b', context)
    if savings_match:
        return f'Save INR {savings_match.group(1)}'

    percent_match = re.search(r'\b(\d{1,2})\s*%\b', context)
    if percent_match:
        return f'{percent_match.group(1)}% goal'

    return 'Savings Goal'


def build_study_video_recommendations(payload: GmailAutoSummaryRequest) -> list[tuple[str, str, str]]:
    subject = infer_study_subject(payload)
    weak_topics = [item.lower() for item in infer_weak_topics(payload)]

    videos: list[tuple[str, str, str]] = [
        (
            f'{subject} Quick Revision',
            f'https://www.youtube.com/results?search_query={quote_plus(f"{subject} quick revision for exam")}',
            'Fast refresh before daily revision block.',
        ),
        (
            'Active Recall Walkthrough',
            f'https://www.youtube.com/results?search_query={quote_plus("active recall study walkthrough")}',
            'Use this method to retain key concepts faster.',
        ),
    ]

    if any('normalization' in topic for topic in weak_topics):
        videos.append(
            (
                'Normalization Masterclass',
                f'https://www.youtube.com/results?search_query={quote_plus("normalization 1nf 2nf 3nf bcnf explained")}',
                'Focus on decomposition and common exam traps.',
            )
        )

    if any('sql' in topic or 'join' in topic for topic in weak_topics):
        videos.append(
            (
                'SQL Joins Visual Practice',
                f'https://www.youtube.com/results?search_query={quote_plus("sql joins visual explanation and practice")}',
                'Strengthen joins using table-wise visual explanation.',
            )
        )

    videos.append(
        (
            'Past Paper Solving Strategy',
            f'https://www.youtube.com/results?search_query={quote_plus(f"{subject} past paper solving strategy")}',
            'Practice under timed constraints to boost exam confidence.',
        )
    )

    unique: list[tuple[str, str, str]] = []
    seen_titles: set[str] = set()
    for title, link, reason in videos:
        if title in seen_titles:
            continue
        unique.append((title, link, reason))
        seen_titles.add(title)

    return unique[:4]


def build_career_video_recommendations(payload: GmailAutoSummaryRequest) -> list[tuple[str, str, str]]:
    role_focus = infer_career_focus(payload)
    return [
        (
            f'{role_focus} Roadmap',
            f'https://www.youtube.com/results?search_query={quote_plus(f"{role_focus} roadmap 2026")}',
            'Get a role-specific learning path and hiring expectations.',
        ),
        (
            'Resume Optimization Clinic',
            f'https://www.youtube.com/results?search_query={quote_plus("resume optimization for software jobs")}',
            'Improve ATS pass rate and recruiter readability.',
        ),
        (
            'Portfolio Review Examples',
            f'https://www.youtube.com/results?search_query={quote_plus("software portfolio review examples")}',
            'Upgrade project storytelling with impact metrics.',
        ),
    ]


def build_category_theme(category: str) -> dict[str, str]:
    if category == 'travel':
        return {
            'badge_bg': '#e1f5ee',
            'badge_text': '#0f6e56',
            'header_start': '#0a1325',
            'header_mid': '#102845',
            'header_end': '#0f6e56',
            'accent_soft': 'rgba(45,212,191,0.24)',
            'button_primary_bg': '#1d9e75',
            'button_primary_text': '#032e2a',
            'button_secondary_bg': '#2dd4bf',
            'button_secondary_text': '#032e2a',
            'button_tertiary_bg': '#22d3ee',
            'button_tertiary_text': '#032038',
        }

    if category == 'health':
        return {
            'badge_bg': '#e6f1fb',
            'badge_text': '#185fa5',
            'header_start': '#0c1426',
            'header_mid': '#12355f',
            'header_end': '#185fa5',
            'accent_soft': 'rgba(56,138,221,0.24)',
            'button_primary_bg': '#185fa5',
            'button_primary_text': '#e8f4ff',
            'button_secondary_bg': '#378add',
            'button_secondary_text': '#f1f7ff',
            'button_tertiary_bg': '#60a5fa',
            'button_tertiary_text': '#07213f',
        }

    if category == 'study':
        return {
            'badge_bg': '#eeedfe',
            'badge_text': '#533ab7',
            'header_start': '#120f26',
            'header_mid': '#2b2468',
            'header_end': '#533ab7',
            'accent_soft': 'rgba(127,119,221,0.26)',
            'button_primary_bg': '#533ab7',
            'button_primary_text': '#f3f2ff',
            'button_secondary_bg': '#7f77dd',
            'button_secondary_text': '#f5f4ff',
            'button_tertiary_bg': '#a78bfa',
            'button_tertiary_text': '#28145a',
        }

    if category == 'career' or category == 'interview':
        return {
            'badge_bg': '#fff2e5',
            'badge_text': '#b45309',
            'header_start': '#23130d',
            'header_mid': '#5f3317',
            'header_end': '#b45309',
            'accent_soft': 'rgba(249,115,22,0.26)',
            'button_primary_bg': '#b45309',
            'button_primary_text': '#fff4e8',
            'button_secondary_bg': '#f59e0b',
            'button_secondary_text': '#3a2408',
            'button_tertiary_bg': '#fb923c',
            'button_tertiary_text': '#40210a',
        }

    if category == 'finance':
        return {
            'badge_bg': '#e8faef',
            'badge_text': '#15803d',
            'header_start': '#0e1f12',
            'header_mid': '#154a27',
            'header_end': '#15803d',
            'accent_soft': 'rgba(34,197,94,0.24)',
            'button_primary_bg': '#15803d',
            'button_primary_text': '#ecfdf3',
            'button_secondary_bg': '#22c55e',
            'button_secondary_text': '#083017',
            'button_tertiary_bg': '#4ade80',
            'button_tertiary_text': '#0d2c15',
        }

    return {
        'badge_bg': '#e0f2fe',
        'badge_text': '#0369a1',
        'header_start': '#0a1325',
        'header_mid': '#17325a',
        'header_end': '#0369a1',
        'accent_soft': 'rgba(56,189,248,0.24)',
        'button_primary_bg': '#0284c7',
        'button_primary_text': '#e8f7ff',
        'button_secondary_bg': '#38bdf8',
        'button_secondary_text': '#032038',
        'button_tertiary_bg': '#7dd3fc',
        'button_tertiary_text': '#032038',
    }


def build_category_meta(payload: GmailAutoSummaryRequest) -> dict[str, str]:
    category = infer_guidance_category(payload)
    destination = infer_destination_label(payload)
    topic = build_topic_label(payload)

    if category == 'travel':
        time_hint = infer_time_hint(payload) or 'Plan ready'
        return {
            'badge': '✈️ Travel Plan',
            'headline': f'Your {destination} solo plan, ready to go.',
            'subline': f'Based on your conversation context - transport, stay, places, and food tailored for {destination}.',
            'metric3_value': time_hint,
            'metric3_label': 'Departure',
            'metric4_value': destination,
            'metric4_label': 'Destination',
            'summary_title': 'AI Travel Briefing',
        }

    if category == 'health':
        return {
            'badge': '🩺 Health Guidance',
            'headline': 'Your wellness reset plan for this week.',
            'subline': 'Based on your conversation about sleep, hydration, and daily energy routine.',
            'metric3_value': infer_sleep_hours(payload),
            'metric3_label': 'Avg Sleep',
            'metric4_value': 'Week Reset',
            'metric4_label': 'Goal',
            'summary_title': 'AI Wellness Briefing',
        }

    if category == 'study':
        subject = infer_study_subject(payload)
        return {
            'badge': '📚 Study Plan',
            'headline': f'Your {subject} preparation roadmap.',
            'subline': 'Based on your weak-topic discussion and exam-focused planning request.',
            'metric3_value': infer_days_until_event(payload),
            'metric3_label': 'Until Exam',
            'metric4_value': subject,
            'metric4_label': 'Subject',
            'summary_title': 'AI Study Briefing',
        }

    if category == 'celebration':
        celebration = infer_celebration_type(payload)
        time_hint = infer_time_hint(payload) or '12:00 AM'
        return {
            'badge': '🎉 Celebration Plan',
            'headline': f'Your {celebration.lower()} wishes and plan.',
            'subline': 'Based on your conversation about a special day, timing, and memorable places.',
            'metric3_value': time_hint,
            'metric3_label': 'Wish Time',
            'metric4_value': celebration,
            'metric4_label': 'Occasion',
            'summary_title': 'AI Celebration Briefing',
        }

    if category == 'finance':
        return {
            'badge': '💰 Finance Plan',
            'headline': 'Your money control checklist is ready.',
            'subline': 'Based on your budgeting and spending conversations with actionable next steps.',
            'metric3_value': infer_finance_target(payload),
            'metric3_label': 'Target',
            'metric4_value': 'This Month',
            'metric4_label': 'Window',
            'summary_title': 'AI Finance Briefing',
        }

    if category == 'interview':
        return {
            'badge': '🎯 Interview Plan',
            'headline': 'Your interview readiness checklist.',
            'subline': 'Based on your role-focused preparation and mock interview context.',
            'metric3_value': infer_career_focus(payload),
            'metric3_label': 'Role Focus',
            'metric4_value': 'Next 7 Days',
            'metric4_label': 'Timeline',
            'summary_title': 'AI Interview Briefing',
        }

    if category == 'career':
        return {
            'badge': '💼 Career Plan',
            'headline': 'Your career progression action plan.',
            'subline': 'Based on your role, interview, and preparation conversations.',
            'metric3_value': infer_career_focus(payload),
            'metric3_label': 'Role Focus',
            'metric4_value': 'Next 7 Days',
            'metric4_label': 'Timeline',
            'summary_title': 'AI Career Briefing',
        }

    return {
        'badge': '🧠 Personalized Guidance',
        'headline': f'Your focused plan for {topic}.',
        'subline': 'Based on your latest user query and assistant context.',
        'metric3_value': 'Priority',
        'metric3_label': 'Focus',
        'metric4_value': 'Next Step',
        'metric4_label': 'Action',
        'summary_title': 'AI Guidance Briefing',
    }


def build_travel_profile(destination: str) -> dict[str, list[dict[str, str]]]:
    if destination.lower() == 'kerala':
        return {
            'places': [
                {
                    'icon': '🏰',
                    'title': 'Fort Kochi & Chinese Fishing Nets',
                    'desc': 'Historic streets, sunset shoreline walk, and lively cafe pockets.',
                    'tags': 'Walkable | Scenic | 2-3 hrs',
                },
                {
                    'icon': '🛶',
                    'title': 'Alleppey Backwaters',
                    'desc': 'Book a shared shikara ride for budget-friendly canal exploration.',
                    'tags': 'Half day | Serene | Water route',
                },
                {
                    'icon': '🌿',
                    'title': 'Munnar Tea Estates',
                    'desc': 'Cool weather hill views and tea valley drives. Carry a light jacket.',
                    'tags': 'Nature | Full day | Cool weather',
                },
            ],
            'hotels': [
                {
                    'name': 'Zostel Kochi',
                    'meta': 'Fort Kochi - social hostel, safe for solo travelers.',
                    'price': 'INR 700-1200/night',
                },
                {
                    'name': 'Gokulam Park Alleppey',
                    'meta': 'Backwater-facing rooms with breakfast options.',
                    'price': 'INR 1800-2600/night',
                },
            ],
            'foods': [
                {
                    'name': 'Kerala Sadya',
                    'meta': 'Traditional banana-leaf meal, best at local lunch restaurants.',
                },
                {
                    'name': 'Appam and Stew',
                    'meta': 'Light breakfast and dinner option in Kochi/Munnar.',
                },
                {
                    'name': 'Karimeen Fry',
                    'meta': 'Signature fish dish around Alleppey side eateries.',
                },
            ],
        }

    return {
        'places': [
            {
                'icon': '📍',
                'title': f'Core spots in {destination}',
                'desc': 'Start with central attractions, then branch into local neighborhoods.',
                'tags': 'Top picks | Map first | Walk route',
            },
            {
                'icon': '🌅',
                'title': f'Sunset and local culture in {destination}',
                'desc': 'Reserve one evening for scenic points and local food streets.',
                'tags': 'Evening plan | Photo spots | Food',
            },
        ],
        'hotels': [
            {
                'name': f'Central stay in {destination}',
                'meta': 'Choose near transit and food zones for easier solo movement.',
                'price': 'Budget + flexible cancellation',
            },
            {
                'name': f'Backup stay in {destination}',
                'meta': 'Keep one backup option to avoid last-minute stress.',
                'price': 'Compare nightly rates',
            },
        ],
        'foods': [
            {
                'name': 'Top local dish',
                'meta': 'Try one signature meal from the destination food guide.',
            },
            {
                'name': 'Popular breakfast option',
                'meta': 'Pick a light morning option near your stay.',
            },
        ],
    }


def build_category_extra_text(payload: GmailAutoSummaryRequest) -> str:
    category = infer_guidance_category(payload)
    destination = infer_destination_label(payload)
    weak_topics = infer_weak_topics(payload)

    if category == 'travel':
        return (
            f'Category insights:\n'
            f'- Destination: {destination}\n'
            '- Includes place shortlist, stay options, local food, and transport guidance.\n'
            '- Built for practical execution with safety and budget focus.\n\n'
        )

    if category == 'health':
        return (
            'Category insights:\n'
            f'- Sleep baseline: {infer_sleep_hours(payload)}\n'
            '- Focus on hydration, sleep consistency, and low-friction daily habits.\n\n'
        )

    if category == 'study':
        weak_list = ', '.join(weak_topics[:3])
        return (
            'Category insights:\n'
            f'- Weak topics detected: {weak_list or "core topics"}\n'
            f'- Study window: {infer_days_until_event(payload)}\n'
            '- Includes topic readiness and session planning support.\n\n'
        )

    if category == 'career' or category == 'interview':
        return (
            'Category insights:\n'
            f'- Career focus: {infer_career_focus(payload)}\n'
            '- Includes role-fit plan, interview readiness, and profile upgrades.\n\n'
        )

    if category == 'finance':
        return (
            'Category insights:\n'
            f'- Finance target: {infer_finance_target(payload)}\n'
            '- Includes budgeting, savings, and risk-control actions.\n\n'
        )

    return ''


def build_personalized_email_subject(payload: GmailAutoSummaryRequest) -> str:
    category = infer_guidance_category(payload)
    topic = build_topic_label(payload)

    if category == 'travel':
        destination = infer_destination_label(payload)
        return compact_text(f'Manas AI Travel Plan: {destination}', 78)
    if category == 'study':
        return compact_text(f'Manas AI Study Plan: {topic}', 78)
    if category == 'career' or category == 'interview':
        return compact_text(f'Manas AI Career Plan: {topic}', 78)
    if category == 'finance':
        return compact_text(f'Manas AI Finance Plan: {topic}', 78)

    return compact_text(f'Manas AI Personalized Guidance: {topic}', 78)


def build_personalized_email_body(payload: GmailAutoSummaryRequest) -> str:
    topic = build_topic_label(payload)
    category = infer_guidance_category(payload)
    user_message = compact_text(payload.latest_user_message or payload.latest_conversation_title, 260) or 'n/a'
    assistant_reply = compact_text(payload.latest_assistant_reply, 520) or compact_text(payload.summary, 320) or 'n/a'
    guidance_summary = build_contextual_guidance_summary(payload)
    category_extra_text = build_category_extra_text(payload)
    next_steps, follow_up_steps = build_guidance_steps(payload)
    notes_tools = build_notes_and_tools(payload)
    resource_links = build_context_resource_links(payload)

    step_block = '\n'.join(f'{index}. {value}' for index, value in enumerate(next_steps, start=1))
    follow_up_block = '\n'.join(f'{index}. {value}' for index, value in enumerate(follow_up_steps, start=1))
    notes_block = '\n'.join(f'{index}. {value}' for index, value in enumerate(notes_tools, start=1))
    resources_block = '\n'.join(f'{index}. {label}: {link}' for index, (label, link) in enumerate(resource_links, start=1))

    return (
        'Hello,\n\n'
        'Your Manas AI personalized guidance email is ready.\n\n'
        f'Focus Topic: {topic}\n'
        f'What you asked: {user_message}\n\n'
        'AI Context Summary:\n'
        f'{guidance_summary}\n\n'
        'Latest Assistant Answer Snippet:\n'
        f'{assistant_reply}\n\n'
        f'Category: {category.title()}\n'
        f'{category_extra_text}'
        'Action Plan - Start Now:\n'
        f'{step_block}\n\n'
        'Follow-up Plan:\n'
        f'{follow_up_block}\n\n'
        'Notes and Tools:\n'
        f'{notes_block}\n\n'
        'Recommended Resources:\n'
        f'{resources_block}\n\n'
        'Sync Snapshot:\n'
        f'- Conversations tracked: {payload.conversations_count}\n'
        f'- Reminders tracked: {payload.reminders_count}\n'
        f'- Timezone: {compact_text(payload.user_timezone, 60) or "Asia/Kolkata"}\n\n'
        'Regards,\n'
        'Manas AI'
    )


def build_brand_links() -> dict[str, str]:
    configured_frontend_url = clean_setting(settings.google_oauth_frontend_redirect_url) or 'http://localhost:3010/customize'
    parsed = urlparse(configured_frontend_url)

    if parsed.scheme and parsed.netloc:
        origin = f'{parsed.scheme}://{parsed.netloc}'
    else:
        origin = 'http://localhost:3010'

    return {
        'origin': origin,
        'workspace_url': resolve_frontend_redirect_url('/home'),
        'customize_url': resolve_frontend_redirect_url('/customize'),
        'reminders_url': resolve_frontend_redirect_url('/reminders'),
        'calendar_url': 'https://calendar.google.com/calendar/u/0/r',
        'chat_url': resolve_frontend_redirect_url('/home'),
        'logo_url': f'{origin}/brand/manas-ai-logo.png',
    }


def build_gmail_test_email_html(payload: GmailTestRequest) -> str:
    subject = escape(compact_text(payload.subject, 120) or 'Manas AI Gmail connector test')
    preview = escape(compact_text(payload.body, 360) or 'This message confirms Gmail connector delivery from Manas AI.')
    brand_links = build_brand_links()
    logo_url = escape(brand_links['logo_url'], quote=True)
    workspace_url = escape(brand_links['workspace_url'], quote=True)
    customize_url = escape(brand_links['customize_url'], quote=True)

    return (
        '<!doctype html>'
        '<html>'
        '<head>'
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<style>'
        '@media only screen and (max-width:620px){'
        '.shell{padding:14px!important;}'
        '.mobile-pad{padding-left:16px!important;padding-right:16px!important;}'
        '.hero-title{font-size:21px!important;line-height:1.3!important;}'
        '.stack-col{display:block!important;width:100%!important;padding:0!important;}'
        '.btn{display:block!important;margin:8px 0 0 0!important;text-align:center!important;}'
        '}'
        '</style>'
        '</head>'
        '<body style="margin:0;padding:0;background:#05070d;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#d7e6ff;">'
        '<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;">'
        'Your Gmail connector is active and ready in Manas AI.'
        '</span>'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#05070d;padding:26px 10px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#0b1221;border-radius:20px;overflow:hidden;border:1px solid #21314d;box-shadow:0 18px 48px rgba(4,10,24,0.5);">'
        '<tr><td class="mobile-pad" style="padding:24px 24px;background:radial-gradient(circle at 84% 8%,rgba(45,212,191,0.26),transparent 34%),linear-gradient(135deg,#0a1325 0%,#102845 58%,#0f3660 100%);color:#e7f2ff;">'
        f'<img src="{logo_url}" alt="Manas AI" width="128" style="display:block;width:128px;max-width:100%;height:auto;opacity:.98;">'
        '<h1 class="hero-title" style="margin:14px 0 0;font-size:24px;line-height:1.3;color:#ffffff;">Gmail Connector Test Successful</h1>'
        '<p style="margin:10px 0 0;font-size:14px;line-height:1.65;color:#d2e8ff;">Branded HTML email delivery is active. Future summaries will keep this premium layout and action-oriented structure.</p>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:18px 24px 8px;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 16px;">'
        '<div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#8fc5ff;font-weight:700;">Email subject</div>'
        f'<div style="margin-top:8px;font-size:16px;line-height:1.5;color:#f3f8ff;font-weight:600;">{subject}</div>'
        '</div>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:10px 24px 8px;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 16px;">'
        '<div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#8fc5ff;font-weight:700;">Preview content</div>'
        f'<div style="margin-top:8px;font-size:14px;line-height:1.68;color:#d4e6ff;">{preview}</div>'
        '</div>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:14px 24px 18px;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
        '<tr>'
        '<td class="stack-col" style="padding:0 8px 8px 0;" width="50%">'
        '<a href="https://www.youtube.com/results?search_query=productivity+workflow+planning" '
        'class="btn" style="display:block;text-align:center;padding:12px 12px;border-radius:10px;background:#2dd4bf;color:#032e2a;text-decoration:none;font-size:13px;font-weight:800;">Learning Resource</a>'
        '</td>'
        '<td class="stack-col" style="padding:0 0 8px 8px;" width="50%">'
        '<a href="https://www.youtube.com/results?search_query=deep+work+focus+session" '
        'class="btn" style="display:block;text-align:center;padding:12px 12px;border-radius:10px;background:#22d3ee;color:#032038;text-decoration:none;font-size:13px;font-weight:800;">Focus Session Guide</a>'
        '</td>'
        '</tr>'
        '</table>'
        '<div style="margin-top:8px;font-size:12px;line-height:1.6;color:#95b6df;">'
        'Next step: use Gmail auto-summary from the connector runtime to receive personalized daily guidance in this rich format.'
        '</div>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:2px 24px 24px;">'
        '<div style="border-top:1px solid #203250;padding-top:12px;font-size:11px;line-height:1.65;color:#84a4ce;">'
        'Manas AI | Memory-first planning and execution copilot.<br>'
        f'<a href="{workspace_url}" style="color:#7dd3fc;text-decoration:none;">Open Workspace</a> | '
        f'<a href="{customize_url}" style="color:#7dd3fc;text-decoration:none;">Manage Connectors</a>'
        '</div>'
        '</td></tr>'

        '</table>'
        '</td></tr>'
        '</table>'
        '</body>'
        '</html>'
    )


def build_personalized_email_html(payload: GmailAutoSummaryRequest) -> str:
    category = infer_guidance_category(payload)
    theme = build_category_theme(category)
    meta = build_category_meta(payload)

    topic = escape(build_topic_label(payload))
    user_message = escape(compact_text(payload.latest_user_message or payload.latest_conversation_title, 280) or 'n/a')
    assistant_reply = escape(compact_text(payload.latest_assistant_reply, 680) or compact_text(payload.summary, 360) or 'n/a')
    guidance_summary = escape(build_contextual_guidance_summary(payload))
    timezone_label = escape(compact_text(payload.user_timezone, 60) or 'Asia/Kolkata')
    conversations_count = max(0, int(payload.conversations_count))
    reminders_count = max(0, int(payload.reminders_count))

    metric3_value = escape(meta['metric3_value'])
    metric3_label = escape(meta['metric3_label'])
    metric4_value = escape(meta['metric4_value'])
    metric4_label = escape(meta['metric4_label'])

    brand_links = build_brand_links()
    workspace_url = escape(brand_links['workspace_url'], quote=True)
    customize_url = escape(brand_links['customize_url'], quote=True)
    reminders_url = escape(brand_links['reminders_url'], quote=True)
    calendar_url = escape(brand_links['calendar_url'], quote=True)
    resume_chat_url = escape(
        append_query_params(
            brand_links['chat_url'],
            {
                'resume': compact_text(payload.latest_user_message or payload.latest_conversation_title, 120) or 'resume-chat',
            },
        ),
        quote=True,
    )

    next_steps, follow_up_steps = build_guidance_steps(payload)
    notes_tools = build_notes_and_tools(payload)
    resource_links = build_context_resource_links(payload)

    next_steps_html = ''.join(f'<li style="margin:0 0 11px 0;">{escape(step)}</li>' for step in next_steps)
    follow_up_html = ''.join(f'<li style="margin:0 0 11px 0;">{escape(step)}</li>' for step in follow_up_steps)
    notes_html = ''.join(f'<li style="margin:0 0 8px 0;">{escape(item)}</li>' for item in notes_tools)

    def render_travel_sections_html() -> str:
        destination = infer_destination_label(payload)
        profile = build_travel_profile(destination)

        place_cards = ''
        for item in profile['places']:
            place_cards += (
                '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:12px 14px;margin:0 0 8px 0;">'
                f'<div style="font-size:14px;font-weight:700;color:#f4f9ff;">{escape(item["icon"])} {escape(item["title"])}</div>'
                f'<div style="margin-top:5px;font-size:12px;line-height:1.6;color:#bfd9fa;">{escape(item["desc"])}</div>'
                f'<div style="margin-top:6px;font-size:11px;color:#95b6df;">{escape(item["tags"])}</div>'
                '</div>'
            )

        hotel_cards = ''
        for item in profile['hotels']:
            hotel_cards += (
                '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:12px 14px;margin:0 0 8px 0;">'
                f'<div style="font-size:13px;font-weight:700;color:#f4f9ff;">🏨 {escape(item["name"])}</div>'
                f'<div style="margin-top:4px;font-size:12px;line-height:1.6;color:#bfd9fa;">{escape(item["meta"])}</div>'
                f'<div style="margin-top:6px;font-size:12px;font-weight:700;color:#9ed9ff;">{escape(item["price"])}</div>'
                '</div>'
            )

        food_items = ''
        for item in profile['foods']:
            food_items += (
                '<li style="margin:0 0 8px 0;">'
                f'<strong>{escape(item["name"])}</strong> - {escape(item["meta"])}'
                '</li>'
            )

        return (
            '<tr><td class="mobile-pad" style="padding:14px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">📍 Top Places To Visit</h3>'
            f'{place_cards}'
            '</td></tr>'
            '<tr><td class="mobile-pad" style="padding:10px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">🏨 Hotel Picks</h3>'
            f'{hotel_cards}'
            '</td></tr>'
            '<tr><td class="mobile-pad" style="padding:10px 26px 0;">'
            '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:14px 16px;">'
            '<h3 style="margin:0 0 8px;font-size:15px;color:#f4f9ff;">🍽️ Must-Try Food</h3>'
            f'<ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.6;color:#bfd9fa;">{food_items}</ul>'
            '</div>'
            '</td></tr>'
        )

    def render_health_sections_html() -> str:
        sleep_hours = infer_sleep_hours(payload)
        hydration_estimate = '2.0L target'
        routine_consistency = f'{min(max(reminders_count, 1), 7)}/7'

        tips = [
            '🌅 Morning sunlight in first 30 minutes after waking helps reset your body clock.',
            '💧 Keep a visible water bottle and finish one full bottle before lunch.',
            '📵 Set a phone-off reminder 30 minutes before sleep for better recovery.',
        ]
        tips_html = ''.join(f'<li style="margin:0 0 8px 0;">{escape(item)}</li>' for item in tips)

        return (
            '<tr><td class="mobile-pad" style="padding:14px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">📊 Wellness Metrics</h3>'
            '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
            '<tr>'
            '<td class="metric-col" style="width:33.33%;padding:0 6px 8px 0;">'
            '<div style="background:#0e1b32;border:1px solid #2a3f61;border-radius:10px;padding:10px 10px;text-align:center;">'
            f'<div style="font-size:18px;font-weight:700;color:#f4f9ff;">{escape(sleep_hours)}</div>'
            '<div style="font-size:11px;color:#9bbce5;">Avg Sleep</div>'
            '</div></td>'
            '<td class="metric-col" style="width:33.33%;padding:0 3px 8px 3px;">'
            '<div style="background:#0e1b32;border:1px solid #2a3f61;border-radius:10px;padding:10px 10px;text-align:center;">'
            f'<div style="font-size:18px;font-weight:700;color:#f4f9ff;">{escape(hydration_estimate)}</div>'
            '<div style="font-size:11px;color:#9bbce5;">Hydration Goal</div>'
            '</div></td>'
            '<td class="metric-col" style="width:33.33%;padding:0 0 8px 6px;">'
            '<div style="background:#0e1b32;border:1px solid #2a3f61;border-radius:10px;padding:10px 10px;text-align:center;">'
            f'<div style="font-size:18px;font-weight:700;color:#f4f9ff;">{escape(routine_consistency)}</div>'
            '<div style="font-size:11px;color:#9bbce5;">Routine Days</div>'
            '</div></td>'
            '</tr></table>'
            '</td></tr>'
            '<tr><td class="mobile-pad" style="padding:10px 26px 0;">'
            '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:14px 16px;">'
            '<h3 style="margin:0 0 8px;font-size:15px;color:#f4f9ff;">💡 AI Health Tips</h3>'
            f'<ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.6;color:#bfd9fa;">{tips_html}</ul>'
            '</div>'
            '</td></tr>'
        )

    def render_study_sections_html() -> str:
        weak_topics = infer_weak_topics(payload)
        subject = infer_study_subject(payload)
        study_videos = build_study_video_recommendations(payload)

        readiness_rows = ''
        default_scores = [82, 58, 41, 66]
        for index, topic_name in enumerate(weak_topics[:4] or ['Core Topic', 'Practice Topic']):
            score = default_scores[index % len(default_scores)]
            readiness_rows += (
                '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:10px 12px;margin:0 0 8px 0;">'
                f'<div style="font-size:13px;font-weight:700;color:#f4f9ff;">📘 {escape(topic_name)}</div>'
                '<div style="height:6px;background:#1a2942;border-radius:4px;margin-top:7px;overflow:hidden;">'
                f'<div style="height:6px;width:{score}%;background:#7f77dd;border-radius:4px;"></div>'
                '</div>'
                f'<div style="margin-top:4px;font-size:11px;color:#9bbce5;">Readiness: {score}%</div>'
                '</div>'
            )

        study_days = ['Mon', 'Tue', 'Wed', 'Thu']
        schedule_rows = ''
        for day_index, day_label in enumerate(study_days, start=1):
            topic_name = weak_topics[(day_index - 1) % max(len(weak_topics), 1)] if weak_topics else f'{subject} Revision'
            schedule_rows += (
                '<div style="border:1px solid #2a3f61;border-radius:10px;background:#0e1b32;padding:10px 12px;margin:0 0 7px 0;">'
                f'<strong style="color:#d7d0ff;">{day_label}</strong> - {escape(topic_name)} focused session (90 min)'
                '</div>'
            )

        video_cards = ''
        for title, link, reason in study_videos:
            safe_link = escape(link, quote=True)
            video_cards += (
                '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:12px 14px;margin:0 0 8px 0;">'
                f'<div style="font-size:13px;font-weight:700;color:#f4f9ff;">🎬 {escape(title)}</div>'
                f'<div style="margin-top:4px;font-size:11px;line-height:1.5;color:#9bbce5;">{escape(reason)}</div>'
                f'<a href="{safe_link}" style="display:inline-block;margin-top:8px;padding:7px 11px;border-radius:8px;background:#7f77dd;color:#f5f4ff;text-decoration:none;font-size:11px;font-weight:700;">Watch on YouTube</a>'
                '</div>'
            )

        return (
            '<tr><td class="mobile-pad" style="padding:14px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">📊 Topic Readiness</h3>'
            f'{readiness_rows}'
            '</td></tr>'
            '<tr><td class="mobile-pad" style="padding:10px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">📅 Study Schedule (4-Day)</h3>'
            f'{schedule_rows}'
            '</td></tr>'
            '<tr><td class="mobile-pad" style="padding:10px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">📺 YouTube Study Picks</h3>'
            f'{video_cards}'
            '</td></tr>'
        )

    def render_finance_sections_html() -> str:
        target = infer_finance_target(payload)
        finance_cards = [
            ('💸 Spend Guard', 'Track non-essential spend daily and lock weekly cap.', 'Weekly cap'),
            ('💰 Savings Engine', 'Auto-transfer money after salary credit before spending.', target),
            ('🧯 Risk Buffer', 'Keep emergency cushion as separate untouchable bucket.', 'Safety first'),
        ]

        finance_html = ''
        for title, desc, metric in finance_cards:
            finance_html += (
                '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:12px 14px;margin:0 0 8px 0;">'
                f'<div style="font-size:13px;font-weight:700;color:#f4f9ff;">{escape(title)}</div>'
                f'<div style="margin-top:4px;font-size:12px;line-height:1.55;color:#bfd9fa;">{escape(desc)}</div>'
                f'<div style="margin-top:6px;font-size:11px;color:#9bbce5;">{escape(metric)}</div>'
                '</div>'
            )

        return (
            '<tr><td class="mobile-pad" style="padding:14px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">💰 Finance Focus Blocks</h3>'
            f'{finance_html}'
            '</td></tr>'
        )

    def render_career_sections_html() -> str:
        role_focus = infer_career_focus(payload)
        video_recos = build_career_video_recommendations(payload)

        role_checklist = [
            f'Role target: {role_focus}',
            'Portfolio update with measurable project impact.',
            'Resume + LinkedIn alignment for same role narrative.',
        ]
        checklist_html = ''.join(f'<li style="margin:0 0 7px 0;">{escape(item)}</li>' for item in role_checklist)

        video_html = ''
        for title, link, reason in video_recos:
            safe_link = escape(link, quote=True)
            video_html += (
                '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:12px 14px;margin:0 0 8px 0;">'
                f'<div style="font-size:13px;font-weight:700;color:#f4f9ff;">🎬 {escape(title)}</div>'
                f'<div style="margin-top:4px;font-size:11px;line-height:1.5;color:#9bbce5;">{escape(reason)}</div>'
                f'<a href="{safe_link}" style="display:inline-block;margin-top:8px;padding:7px 11px;border-radius:8px;background:#f59e0b;color:#3a2408;text-decoration:none;font-size:11px;font-weight:700;">Open Video</a>'
                '</div>'
            )

        return (
            '<tr><td class="mobile-pad" style="padding:14px 26px 0;">'
            '<div style="border:1px solid #2a3f61;border-radius:12px;background:#0e1b32;padding:14px 16px;">'
            '<h3 style="margin:0 0 8px;font-size:15px;color:#f4f9ff;">💼 Career Readiness</h3>'
            f'<ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.6;color:#bfd9fa;">{checklist_html}</ul>'
            '</div>'
            '</td></tr>'
            '<tr><td class="mobile-pad" style="padding:10px 26px 0;">'
            '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">📺 Career Video Picks</h3>'
            f'{video_html}'
            '</td></tr>'
        )

    category_extra_sections_html = ''
    if category == 'travel':
        category_extra_sections_html = render_travel_sections_html()
    elif category == 'health':
        category_extra_sections_html = render_health_sections_html()
    elif category == 'study':
        category_extra_sections_html = render_study_sections_html()
    elif category == 'finance':
        category_extra_sections_html = render_finance_sections_html()
    elif category in {'career', 'interview'}:
        category_extra_sections_html = render_career_sections_html()

    resource_button_backgrounds = [theme['button_secondary_bg'], theme['button_tertiary_bg'], '#38bdf8']
    resource_button_text_colors = [theme['button_secondary_text'], theme['button_tertiary_text'], '#06273a']
    resource_buttons_html_parts: list[str] = []
    for index, (label, link) in enumerate(resource_links, start=1):
        safe_link = escape(link, quote=True)
        safe_label = escape(compact_text(label, 42) or f'Resource {index}')
        background_color = resource_button_backgrounds[(index - 1) % len(resource_button_backgrounds)]
        text_color = resource_button_text_colors[(index - 1) % len(resource_button_text_colors)]
        resource_buttons_html_parts.append(
            (
                '<a '
                f'href="{safe_link}" '
                'style="display:inline-block;margin:6px 8px 6px 0;padding:11px 15px;'
                f'border-radius:10px;background:{background_color};color:{text_color};text-decoration:none;'
                'font-size:13px;font-weight:800;"'
                f'>{safe_label}</a>'
            )
        )
    resource_buttons_html = ''.join(resource_buttons_html_parts)

    notes_title_map = {
        'travel': 'Trip Notes and Tools',
        'health': 'Health Notes and Tools',
        'study': 'Study Notes and Tools',
        'finance': 'Finance Notes and Tools',
        'career': 'Career Notes and Tools',
        'interview': 'Interview Notes and Tools',
    }
    resources_title_map = {
        'travel': 'Trip Resources',
        'health': 'Health Resources',
        'study': 'Study Resources',
        'finance': 'Finance Resources',
        'career': 'Career Resources',
        'interview': 'Interview Resources',
    }
    notes_title = notes_title_map.get(category, 'Notes and Tools')
    resources_title = resources_title_map.get(category, 'Resources')

    return (
        '<!doctype html>'
        '<html>'
        '<head>'
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        '<style>'
        '@media only screen and (max-width:620px){'
        '.mobile-pad{padding-left:16px!important;padding-right:16px!important;}'
        '.hero-title{font-size:22px!important;line-height:1.32!important;}'
        '.stack-col{display:block!important;width:100%!important;padding:0!important;}'
        '.metric-col{display:block!important;width:100%!important;padding:0 0 8px 0!important;}'
        '.btn{display:block!important;margin:8px 0 0 0!important;text-align:center!important;}'
        '}'
        '</style>'
        '</head>'
        '<body style="margin:0;padding:0;background:#05070d;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#d7e6ff;">'
        '<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;">'
        'Conversation-aware guidance email generated by Manas AI.'
        '</span>'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#05070d;padding:22px 10px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:700px;background:#0b1221;border-radius:20px;overflow:hidden;border:1px solid #20324d;box-shadow:0 18px 48px rgba(4,10,24,0.5);">'
        f'<tr><td class="mobile-pad" style="padding:24px 26px 20px;background:radial-gradient(circle at 84% 8%,{theme["accent_soft"]},transparent 34%),linear-gradient(135deg,{theme["header_start"]} 0%,{theme["header_mid"]} 58%,{theme["header_end"]} 100%);color:#ecf5ff;">'
        '<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0;">'
        '<tr>'
        '<td style="width:42px;vertical-align:middle;">'
        f'<div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,{theme["button_secondary_bg"]},{theme["button_tertiary_bg"]});color:#032038;font-size:18px;font-weight:900;line-height:34px;text-align:center;">M</div>'
        '</td>'
        '<td style="vertical-align:middle;">'
        '<div style="font-size:17px;line-height:1.2;font-weight:800;color:#f8fcff;">Manas AI</div>'
        '<div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#bcdcff;opacity:.9;">Personalized Guidance</div>'
        '</td>'
        '</tr>'
        '</table>'
        f'<div style="display:inline-block;margin-top:10px;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.06em;background:{theme["badge_bg"]};color:{theme["badge_text"]};text-transform:uppercase;">{escape(meta["badge"])}</div>'
        f'<h1 class="hero-title" style="margin:10px 0 0;font-size:30px;line-height:1.22;color:#ffffff;">{escape(meta["headline"])}</h1>'
        f'<p style="margin:11px 0 0;font-size:14px;line-height:1.62;color:#d5e9ff;">{escape(meta["subline"])}</p>'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;">'
        '<tr>'
        '<td class="metric-col" style="width:25%;padding:0 6px 0 0;">'
        '<div style="background:rgba(15,25,46,0.88);border:1px solid rgba(125,211,252,0.38);border-radius:12px;padding:10px 11px;text-align:center;">'
        f'<div style="font-size:20px;font-weight:700;line-height:1.2;margin-top:2px;color:#f6fbff;">{conversations_count}</div>'
        '<div style="font-size:11px;line-height:1.3;color:#9ec6f4;">Conversations</div>'
        '</div></td>'
        '<td class="metric-col" style="width:25%;padding:0 3px;">'
        '<div style="background:rgba(15,25,46,0.88);border:1px solid rgba(125,211,252,0.38);border-radius:12px;padding:10px 11px;text-align:center;">'
        f'<div style="font-size:20px;font-weight:700;line-height:1.2;margin-top:2px;color:#f6fbff;">{reminders_count}</div>'
        '<div style="font-size:11px;line-height:1.3;color:#9ec6f4;">Reminders</div>'
        '</div></td>'
        '<td class="metric-col" style="width:25%;padding:0 3px;">'
        '<div style="background:rgba(15,25,46,0.88);border:1px solid rgba(125,211,252,0.38);border-radius:12px;padding:10px 11px;text-align:center;">'
        f'<div style="font-size:20px;font-weight:700;line-height:1.2;margin-top:2px;color:#f6fbff;">{metric3_value}</div>'
        f'<div style="font-size:11px;line-height:1.3;color:#9ec6f4;">{metric3_label}</div>'
        '</div></td>'
        '<td class="metric-col" style="width:25%;padding:0 0 0 6px;">'
        '<div style="background:rgba(15,25,46,0.88);border:1px solid rgba(125,211,252,0.38);border-radius:12px;padding:10px 11px;text-align:center;">'
        f'<div style="font-size:20px;font-weight:700;line-height:1.2;margin-top:2px;color:#f6fbff;">{metric4_value}</div>'
        f'<div style="font-size:11px;line-height:1.3;color:#9ec6f4;">{metric4_label}</div>'
        '</div></td>'
        '</tr>'
        '</table>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:18px 26px 8px;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 16px;">'
        '<div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#8fc5ff;font-weight:700;">📩 Your Message</div>'
        f'<div style="margin-top:7px;font-size:14px;line-height:1.65;color:#d7e8ff;">{user_message}</div>'
        '</div>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:8px 26px 8px;">'
        f'<h2 style="margin:0 0 10px;font-size:18px;color:#f4f9ff;">🤖 {escape(meta["summary_title"])}</h2>'
        '<div style="border:1px solid #25436b;border-radius:12px;background:#0d1a30;padding:11px 12px;">'
        '<div style="font-size:11px;text-transform:uppercase;letter-spacing:.9px;color:#9fcfff;font-weight:700;">✦ Generated for you</div>'
        f'<div style="margin-top:6px;font-size:13px;line-height:1.68;color:#cae1ff;">{guidance_summary}</div>'
        f'<div style="margin-top:8px;font-size:12px;line-height:1.68;color:#a8c7ea;">{assistant_reply}</div>'
        '</div>'
        '<div style="margin-top:14px;">'
        f'<a href="{resume_chat_url}" class="btn" style="display:inline-block;padding:12px 16px;border-radius:10px;background:{theme["button_primary_bg"]};color:{theme["button_primary_text"]};text-decoration:none;font-size:13px;font-weight:800;">💬 Resume Chat</a>'
        f'<a href="{reminders_url}" class="btn" style="display:inline-block;padding:12px 16px;border-radius:10px;background:{theme["button_secondary_bg"]};color:{theme["button_secondary_text"]};text-decoration:none;font-size:13px;font-weight:800;margin-left:8px;">🔔 Open Reminders</a>'
        f'<a href="{calendar_url}" class="btn" style="display:inline-block;padding:12px 16px;border-radius:10px;background:{theme["button_tertiary_bg"]};color:{theme["button_tertiary_text"]};text-decoration:none;font-size:13px;font-weight:800;margin-left:8px;">📅 Open Calendar</a>'
        f'<a href="{workspace_url}" class="btn" style="display:inline-block;padding:12px 16px;border-radius:10px;background:#3b82f6;color:#ecf5ff;text-decoration:none;font-size:13px;font-weight:800;margin-left:8px;">🧭 Open Workspace</a>'
        '</div>'
        '</td></tr>'

        f'{category_extra_sections_html}'

        '<tr><td class="mobile-pad" style="padding:16px 26px 2px;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
        '<tr>'
        '<td class="stack-col" valign="top" style="width:50%;padding:0 8px 10px 0;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 14px 8px;height:100%;">'
        '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">⚡ Action Plan - Start Now</h3>'
        f'<ol style="margin:0;padding-left:20px;font-size:13px;line-height:1.6;color:#bfd9fa;">{next_steps_html}</ol>'
        '</div>'
        '</td>'
        '<td class="stack-col" valign="top" style="width:50%;padding:0 0 10px 8px;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 14px 8px;height:100%;">'
        '<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">🧩 Follow-up Plan</h3>'
        f'<ol style="margin:0;padding-left:20px;font-size:13px;line-height:1.6;color:#bfd9fa;">{follow_up_html}</ol>'
        '</div>'
        '</td>'
        '</tr>'
        '</table>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:8px 26px 0;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 16px;">'
        f'<h3 style="margin:0 0 10px;font-size:15px;color:#f4f9ff;">🧰 {escape(notes_title)}</h3>'
        '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.65;color:#bfd9fa;">'
        f'{notes_html}'
        '</ul>'
        '</div>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:14px 26px 0;">'
        '<div style="border:1px solid #234063;border-radius:14px;background:#0f1b32;padding:14px 16px;">'
        f'<h3 style="margin:0 0 8px;font-size:15px;color:#f4f9ff;">🔗 {escape(resources_title)}</h3>'
        '<div style="font-size:12px;line-height:1.5;color:#9bbce5;margin-bottom:6px;">Resources selected from your latest conversation context.</div>'
        f'<div style="margin-top:4px;">{resource_buttons_html}</div>'
        '</div>'
        '</td></tr>'

        '<tr><td class="mobile-pad" style="padding:14px 26px 22px;">'
        '<div style="border-top:1px solid #203250;padding-top:12px;font-size:12px;line-height:1.65;color:#9bbce5;">'
        f'Conversations tracked: <strong>{conversations_count}</strong> | '
        f'Reminders tracked: <strong>{reminders_count}</strong> | '
        f'Timezone: <strong>{timezone_label}</strong><br>'
        'Tip: Continue this chat for a sharper plan based on your next message update.<br>'
        'Manas AI | Memory-first planning and execution copilot.<br>'
        f'<a href="{workspace_url}" style="color:#7dd3fc;text-decoration:none;">Open Workspace</a> | '
        f'<a href="{reminders_url}" style="color:#7dd3fc;text-decoration:none;">Open Reminders</a> | '
        f'<a href="{calendar_url}" style="color:#7dd3fc;text-decoration:none;">Open Calendar</a> | '
        f'<a href="{resume_chat_url}" style="color:#7dd3fc;text-decoration:none;">Resume Chat</a> | '
        f'<a href="{customize_url}" style="color:#7dd3fc;text-decoration:none;">Manage Connectors</a>'
        '</div>'
        '</td></tr>'

        '</table>'
        '</td></tr>'
        '</table>'
        '</body>'
        '</html>'
    )


def build_google_scopes(connector: str) -> list[str]:
    normalized = connector.strip().lower()

    scopes = [GOOGLE_SCOPE_OPENID, GOOGLE_SCOPE_EMAIL, GOOGLE_SCOPE_PROFILE]
    if normalized == 'gmail':
        scopes.append(GOOGLE_SCOPE_GMAIL_SEND)
    elif normalized in {'google-calendar', 'calendar'}:
        scopes.append(GOOGLE_SCOPE_CALENDAR_EVENTS)
    else:
        scopes.extend([GOOGLE_SCOPE_GMAIL_SEND, GOOGLE_SCOPE_CALENDAR_EVENTS])

    # Keep stable ordering while deduplicating.
    return list(dict.fromkeys(scopes))


def build_google_auth_url(*, connector: str, state: str) -> str:
    scopes = build_google_scopes(connector)

    query = urlencode(
        {
            'client_id': clean_setting(settings.google_oauth_client_id),
            'redirect_uri': clean_setting(settings.google_oauth_redirect_uri),
            'response_type': 'code',
            'access_type': 'offline',
            'prompt': 'consent',
            'include_granted_scopes': 'true',
            'scope': ' '.join(scopes),
            'state': state,
        }
    )

    return f'https://accounts.google.com/o/oauth2/v2/auth?{query}'


def cleanup_oauth_state_records() -> None:
    now = datetime.now(timezone.utc)
    expires_before = now - timedelta(seconds=OAUTH_STATE_TTL_SECONDS)

    with _oauth_state_lock:
        expired_keys = [
            key
            for key, record in _oauth_state_store.items()
            if record.created_at < expires_before
        ]
        for key in expired_keys:
            _oauth_state_store.pop(key, None)


def store_oauth_state(*, user_id: str, connector: str, return_to: str) -> str:
    cleanup_oauth_state_records()

    state = secrets.token_urlsafe(32)
    record = OAuthStateRecord(
        user_id=user_id,
        connector=connector,
        return_to=return_to,
        created_at=datetime.now(timezone.utc),
    )

    with _oauth_state_lock:
        _oauth_state_store[state] = record

    return state


def pop_oauth_state(state: str) -> Optional[OAuthStateRecord]:
    cleanup_oauth_state_records()

    with _oauth_state_lock:
        return _oauth_state_store.pop(state, None)


def map_google_connector_exception(user_id: Optional[str], exc: Exception) -> HTTPException:
    message = str(exc).strip()
    normalized = message.lower()

    if 'refresh token is invalid' in normalized or 'invalid_grant' in normalized:
        if user_id:
            try:
                revoke_google_connector_token(user_id)
            except RuntimeError:
                pass

        return HTTPException(
            status_code=401,
            detail='Google connector token is invalid or revoked. Please reconnect Gmail/Calendar.',
        )

    if 'not authorized' in normalized or 'unauthorized_client' in normalized:
        return HTTPException(
            status_code=403,
            detail='Google OAuth client is not authorized for this token/scopes.',
        )

    if 'insufficient permissions' in normalized or 'insufficient authentication scopes' in normalized:
        return HTTPException(
            status_code=403,
            detail='Google token does not have required Gmail/Calendar scopes.',
        )

    if 'unable to connect' in normalized:
        return HTTPException(status_code=502, detail=message)

    return HTTPException(status_code=500, detail=message or 'Google connector operation failed.')


def map_notification_connector_exception(exc: Exception) -> HTTPException:
    message = str(exc).strip()
    normalized = message.lower()

    if 'authentication required' in normalized or 'invalid supabase session token' in normalized:
        return HTTPException(status_code=401, detail=message)

    if 'missing' in normalized and 'table' in normalized:
        return HTTPException(status_code=503, detail=message)

    if 'firebase_credentials' in normalized:
        return HTTPException(status_code=503, detail=message)

    if 'unable to connect' in normalized:
        return HTTPException(status_code=502, detail=message)

    return HTTPException(status_code=500, detail=message or 'Notification connector operation failed.')


def map_sms_connector_exception(exc: Exception) -> HTTPException:
    message = str(exc).strip()
    normalized = message.lower()

    if 'authentication required' in normalized or 'invalid supabase session token' in normalized:
        return HTTPException(status_code=401, detail=message)

    if 'missing' in normalized and 'table' in normalized:
        return HTTPException(status_code=503, detail=message)

    if 'twilio' in normalized or 'sms' in normalized:
        return HTTPException(status_code=503, detail=message)

    if 'phone number' in normalized:
        return HTTPException(status_code=400, detail=message)

    if 'unable to connect' in normalized:
        return HTTPException(status_code=502, detail=message)

    return HTTPException(status_code=500, detail=message or 'SMS connector operation failed.')


def get_active_google_connection(user_id: str) -> dict[str, object]:
    try:
        record = load_google_connector_token(user_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if not record:
        raise HTTPException(status_code=409, detail='Google account is not connected. Please connect first.')

    encrypted_refresh_token = str(record.get('refresh_token_encrypted') or '').strip()
    if not encrypted_refresh_token:
        raise HTTPException(status_code=409, detail='Stored Google connector token is missing. Please reconnect.')

    try:
        refresh_token = decrypt_connector_secret(settings.secret_key, encrypted_refresh_token)
    except ValueError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    account_email = str(record.get('account_email') or '').strip()
    scopes_raw = record.get('scopes')
    scopes = scopes_raw if isinstance(scopes_raw, list) else []

    return {
        'refresh_token': refresh_token,
        'account_email': account_email,
        'scopes': [str(item).strip() for item in scopes if str(item).strip()],
    }


def build_gmail_service(refresh_token: str, account_email: str) -> GmailService:
    return GmailService(
        client_id=settings.google_oauth_client_id,
        client_secret=settings.google_oauth_client_secret,
        refresh_token=refresh_token,
        account_email=account_email,
        token_url=settings.google_oauth_token_url,
    )


def build_calendar_service(refresh_token: str, timezone_name: str) -> GoogleCalendarService:
    return GoogleCalendarService(
        client_id=settings.google_oauth_client_id,
        client_secret=settings.google_oauth_client_secret,
        refresh_token=refresh_token,
        calendar_id=settings.google_calendar_id,
        timezone=timezone_name,
        token_url=settings.google_oauth_token_url,
    )


@router.get('/google/oauth/start', response_model=GoogleOAuthStartResponse)
def start_google_oauth(
    connector: str = Query(default='both'),
    return_to: str = Query(default='/customize'),
    authorization: Optional[str] = Header(default=None),
) -> GoogleOAuthStartResponse:
    require_google_oauth_settings()
    user_id = resolve_authenticated_user_id(authorization)

    normalized_connector = connector.strip().lower() or 'both'
    if normalized_connector not in {'gmail', 'google-calendar', 'calendar', 'both'}:
        raise HTTPException(status_code=400, detail='Unsupported connector. Use gmail, google-calendar, or both.')

    state = store_oauth_state(user_id=user_id, connector=normalized_connector, return_to=return_to)
    auth_url = build_google_auth_url(connector=normalized_connector, state=state)
    return GoogleOAuthStartResponse(auth_url=auth_url)


@router.get('/google/oauth/callback')
def google_oauth_callback(
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    error_description: Optional[str] = Query(default=None),
):
    fallback_redirect = resolve_frontend_redirect_url('/customize')

    if error:
        redirect_url = append_query_params(
            fallback_redirect,
            {
                'google_oauth': 'failed',
                'reason': error,
                'message': (error_description or 'Google OAuth authorization failed.').strip(),
            },
        )
        return RedirectResponse(url=redirect_url, status_code=302)

    if not state or not code:
        redirect_url = append_query_params(
            fallback_redirect,
            {
                'google_oauth': 'failed',
                'reason': 'missing_parameters',
                'message': 'Missing OAuth state or code.',
            },
        )
        return RedirectResponse(url=redirect_url, status_code=302)

    state_record = pop_oauth_state(state)
    if not state_record:
        redirect_url = append_query_params(
            fallback_redirect,
            {
                'google_oauth': 'failed',
                'reason': 'invalid_state',
                'message': 'OAuth state is invalid or expired. Please try connecting again.',
            },
        )
        return RedirectResponse(url=redirect_url, status_code=302)

    user_id = state_record.user_id
    redirect_target = resolve_frontend_redirect_url(state_record.return_to)

    try:
        token_payload = exchange_authorization_code_for_tokens(
            client_id=settings.google_oauth_client_id,
            client_secret=settings.google_oauth_client_secret,
            code=code,
            redirect_uri=settings.google_oauth_redirect_uri,
            token_url=settings.google_oauth_token_url,
        )

        access_token = str(token_payload.get('access_token') or '').strip()
        refresh_token = str(token_payload.get('refresh_token') or '').strip()

        existing_record = load_google_connector_token(user_id)
        if not refresh_token and existing_record:
            refresh_token_encrypted = str(existing_record.get('refresh_token_encrypted') or '').strip()
        elif refresh_token:
            refresh_token_encrypted = encrypt_connector_secret(settings.secret_key, refresh_token)
        else:
            raise RuntimeError('Google OAuth did not return a refresh token. Reconnect with prompt=consent.')

        account_email = fetch_google_user_email(access_token=access_token)
        scopes = [
            value.strip()
            for value in str(token_payload.get('scope') or '').split(' ')
            if value.strip()
        ]
        if not scopes and existing_record:
            raw_scopes = existing_record.get('scopes')
            if isinstance(raw_scopes, list):
                scopes = [str(item).strip() for item in raw_scopes if str(item).strip()]

        upsert_google_connector_token(
            user_id=user_id,
            account_email=account_email,
            scopes=scopes,
            refresh_token_encrypted=refresh_token_encrypted,
        )
    except Exception as exc:
        redirect_url = append_query_params(
            redirect_target,
            {
                'google_oauth': 'failed',
                'reason': 'callback_error',
                'message': str(exc).strip() or 'Unable to complete Google OAuth callback.',
            },
        )
        return RedirectResponse(url=redirect_url, status_code=302)

    success_redirect = append_query_params(
        redirect_target,
        {
            'google_oauth': 'connected',
            'connector': state_record.connector,
        },
    )
    return RedirectResponse(url=success_redirect, status_code=302)


@router.get('/google/status', response_model=GoogleConnectorStatusResponse)
def google_connector_status(authorization: Optional[str] = Header(default=None)) -> GoogleConnectorStatusResponse:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        record = load_google_connector_token(user_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if not record:
        return GoogleConnectorStatusResponse(connected=False, needs_reconnect=False)

    scopes_raw = record.get('scopes')
    scopes = scopes_raw if isinstance(scopes_raw, list) else []

    return GoogleConnectorStatusResponse(
        connected=True,
        account_email=str(record.get('account_email') or '').strip() or None,
        scopes=[str(item).strip() for item in scopes if str(item).strip()],
        needs_reconnect=False,
    )


@router.post('/google/disconnect')
def google_connector_disconnect(authorization: Optional[str] = Header(default=None)) -> dict[str, bool]:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        revoke_google_connector_token(user_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    # Keep disconnect non-blocking even when runtime connector-state table is not provisioned yet.
    try:
        state = load_connector_runtime_state(user_id)
        upsert_connector_runtime_state(
            user_id=user_id,
            messages_enabled=bool(state.get('messages')),
            notifications_enabled=bool(state.get('notifications')),
            gmail_enabled=False,
            google_calendar_enabled=False,
        )
    except RuntimeError:
        pass

    return {'disconnected': True}


@router.get('/state', response_model=ConnectorRuntimeStateResponse)
def get_connector_runtime_state(authorization: Optional[str] = Header(default=None)) -> ConnectorRuntimeStateResponse:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        state = load_connector_runtime_state(user_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return ConnectorRuntimeStateResponse(
        notifications=bool(state.get('notifications')),
        messages=bool(state.get('messages')),
        gmail=bool(state.get('gmail')),
        google_calendar=bool(state.get('google-calendar')),
    )


@router.post('/state', response_model=ConnectorRuntimeStateResponse)
def sync_connector_runtime_state(
    payload: ConnectorRuntimeStateRequest,
    authorization: Optional[str] = Header(default=None),
) -> ConnectorRuntimeStateResponse:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        upsert_connector_runtime_state(
            user_id=user_id,
            messages_enabled=payload.messages,
            notifications_enabled=payload.notifications,
            gmail_enabled=payload.gmail,
            google_calendar_enabled=payload.google_calendar,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return ConnectorRuntimeStateResponse(
        notifications=payload.notifications,
        messages=payload.messages,
        gmail=payload.gmail,
        google_calendar=payload.google_calendar,
    )


@router.get('/messages/phone', response_model=MessagePhoneResponse)
def get_message_phone(authorization: Optional[str] = Header(default=None)) -> MessagePhoneResponse:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        phone_number = get_active_user_phone_number(user_id)
    except Exception as exc:
        raise map_sms_connector_exception(exc) from exc

    if not phone_number:
        return MessagePhoneResponse(configured=False, masked_phone_number=None)

    return MessagePhoneResponse(configured=True, masked_phone_number=mask_phone_number(phone_number))


@router.post('/messages/phone', response_model=MessagePhoneResponse)
def register_message_phone(
    payload: MessagePhoneRegisterRequest,
    authorization: Optional[str] = Header(default=None),
) -> MessagePhoneResponse:
    user_id = resolve_authenticated_user_id(authorization)

    phone_number = normalize_phone_number(payload.phone_number)
    try:
        upsert_user_phone_number(user_id=user_id, phone_number=phone_number)
    except Exception as exc:
        raise map_sms_connector_exception(exc) from exc

    return MessagePhoneResponse(configured=True, masked_phone_number=mask_phone_number(phone_number))


@router.delete('/messages/phone', response_model=MessagePhoneResponse)
def unregister_message_phone(authorization: Optional[str] = Header(default=None)) -> MessagePhoneResponse:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        revoke_user_phone_number(user_id=user_id)
    except Exception as exc:
        raise map_sms_connector_exception(exc) from exc

    return MessagePhoneResponse(configured=False, masked_phone_number=None)


@router.post('/notifications/register-device')
def register_notification_device(
    payload: NotificationDeviceRegisterRequest,
    authorization: Optional[str] = Header(default=None),
) -> dict[str, bool]:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        upsert_device_token(
            user_id=user_id,
            device_token=payload.device_token,
            device_platform=payload.device_platform,
            timezone_name=payload.timezone or '',
            user_agent=payload.user_agent or '',
            device_label=payload.device_label or '',
        )
    except Exception as exc:
        raise map_notification_connector_exception(exc) from exc

    return {'registered': True}


@router.post('/notifications/unregister-device')
def unregister_notification_device(
    payload: NotificationDeviceUnregisterRequest,
    authorization: Optional[str] = Header(default=None),
) -> dict[str, bool]:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        revoke_device_token(user_id=user_id, device_token=payload.device_token)
    except Exception as exc:
        raise map_notification_connector_exception(exc) from exc

    return {'unregistered': True}


@router.post('/notifications/push', response_model=NotificationPushResponse)
def send_notification_push(
    payload: NotificationPushRequest,
    authorization: Optional[str] = Header(default=None),
) -> NotificationPushResponse:
    user_id = resolve_authenticated_user_id(authorization)

    try:
        device_tokens = list_active_device_tokens(user_id)
        if not device_tokens:
            return NotificationPushResponse(sent_count=0, failed_count=0, invalidated_tokens=0)

        safe_data = {
            str(key): compact_text(str(value), 240)
            for key, value in payload.data.items()
            if str(key).strip()
        }

        result = send_push_to_device_tokens(
            device_tokens=device_tokens,
            title=payload.title,
            body=payload.body,
            data=safe_data,
        )

        invalid_tokens = [str(item).strip() for item in result.get('invalid_tokens', []) if str(item).strip()]
        for invalid_token in invalid_tokens:
            try:
                revoke_device_token(user_id=user_id, device_token=invalid_token)
            except Exception:
                continue

        return NotificationPushResponse(
            sent_count=int(result.get('sent_count', 0)),
            failed_count=int(result.get('failed_count', 0)),
            invalidated_tokens=len(invalid_tokens),
        )
    except Exception as exc:
        raise map_notification_connector_exception(exc) from exc


@router.post('/gmail/test', response_model=GmailTestResponse)
def test_gmail_connector(payload: GmailTestRequest, authorization: Optional[str] = Header(default=None)) -> GmailTestResponse:
    user_id = resolve_authenticated_user_id(authorization)
    require_google_oauth_settings()

    connection = get_active_google_connection(user_id)
    service = build_gmail_service(connection['refresh_token'], connection['account_email'])
    html_body = build_gmail_test_email_html(payload)

    try:
        result = service.send_test_email(
            to_email=str(payload.to_email),
            subject=payload.subject,
            body=payload.body,
            html_body=html_body,
        )
    except Exception as exc:
        raise map_google_connector_exception(user_id, exc) from exc

    return GmailTestResponse(
        id=result.get('id', ''),
        threadId=result.get('threadId', ''),
        to_email=payload.to_email,
        sent_at=datetime.now(timezone.utc).isoformat(),
    )


@router.post('/calendar/test-event', response_model=CalendarTestResponse)
def create_calendar_test_event(payload: CalendarTestRequest, authorization: Optional[str] = Header(default=None)) -> CalendarTestResponse:
    user_id = resolve_authenticated_user_id(authorization)
    require_google_oauth_settings()

    connection = get_active_google_connection(user_id)
    effective_timezone = (payload.timezone or settings.google_calendar_timezone).strip() or 'Asia/Kolkata'
    service = build_calendar_service(connection['refresh_token'], effective_timezone)

    try:
        result = service.create_test_event(
            summary=payload.summary,
            description=payload.description,
            start_at=payload.start_at,
            end_at=payload.end_at,
            timezone=effective_timezone,
        )
    except Exception as exc:
        raise map_google_connector_exception(user_id, exc) from exc

    return CalendarTestResponse(
        id=result.get('id', ''),
        status=result.get('status', ''),
        html_link=result.get('htmlLink', ''),
        timezone=effective_timezone,
    )


@router.post('/gmail/auto-summary')
def send_gmail_auto_summary(payload: GmailAutoSummaryRequest, authorization: Optional[str] = Header(default=None)) -> dict[str, str]:
    user_id = resolve_authenticated_user_id(authorization)
    require_google_oauth_settings()

    connection = get_active_google_connection(user_id)
    account_email = connection['account_email']
    service = build_gmail_service(connection['refresh_token'], account_email)

    subject = build_personalized_email_subject(payload)
    body = build_personalized_email_body(payload)
    html_body = build_personalized_email_html(payload)

    try:
        result = service.send_email(
            to_email=account_email,
            subject=subject,
            body=body,
            html_body=html_body,
        )
    except Exception as exc:
        raise map_google_connector_exception(user_id, exc) from exc

    return {
        'id': result.get('id', ''),
        'threadId': result.get('threadId', ''),
    }


@router.post('/calendar/sync-reminders', response_model=CalendarSyncRemindersResponse)
def sync_calendar_reminders(payload: CalendarSyncRemindersRequest, authorization: Optional[str] = Header(default=None)) -> CalendarSyncRemindersResponse:
    user_id = resolve_authenticated_user_id(authorization)
    require_google_oauth_settings()

    connection = get_active_google_connection(user_id)
    effective_timezone = (payload.timezone or settings.google_calendar_timezone).strip() or 'Asia/Kolkata'
    service = build_calendar_service(connection['refresh_token'], effective_timezone)

    event_ids: list[str] = []

    for reminder in payload.reminders[:6]:
        try:
            result = service.upsert_reminder_event(
                user_id=user_id,
                reminder_id=reminder.id,
                title=reminder.title,
                due_at=reminder.due_at,
                description=reminder.description or 'Synced from Manas AI reminder runtime.',
                timezone=effective_timezone,
            )
            event_ids.append(result.get('id', ''))
        except Exception as exc:
            raise map_google_connector_exception(user_id, exc) from exc

    return CalendarSyncRemindersResponse(
        synced_count=len(event_ids),
        event_ids=[event_id for event_id in event_ids if event_id],
    )
