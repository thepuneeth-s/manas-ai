from __future__ import annotations

from collections import defaultdict
from datetime import datetime
import hashlib
from threading import Lock
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app.db.supabase import get_supabase_user_from_token

router = APIRouter()

_memory_store: dict[str, dict[str, 'MemoryItem']] = defaultdict(dict)
_memory_store_lock = Lock()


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


def normalize_confidence(value: str) -> str:
    normalized = value.strip().lower()
    if normalized == 'high':
        return 'High'
    if normalized == 'low':
        return 'Low'
    return 'Medium'


def normalize_memory_item(item: 'MemoryItem') -> 'MemoryItem':
    if item.id.strip():
        clean_id = item.id.strip()
    else:
        digest = hashlib.sha1(f'{item.title}|{item.summary}'.encode('utf-8')).hexdigest()[:12]
        clean_id = f'memory-{digest}'

    clean_tags = [tag.strip() for tag in item.tags if tag.strip()][:12]

    storage = item.storage
    if storage == 'local':
        storage = 'hybrid'

    return MemoryItem(
        id=clean_id[:96],
        title=' '.join(item.title.strip().split())[:160] or 'Memory insight',
        summary=' '.join(item.summary.strip().split())[:600] or 'No summary available.',
        source=' '.join(item.source.strip().split())[:240] or 'Unknown source',
        updated_at=item.updated_at.strip() or 'just now',
        confidence=normalize_confidence(item.confidence),
        kind=item.kind,
        storage=storage,
        pinned=item.pinned,
        tags=clean_tags,
    )


def sort_memories(memories: list['MemoryItem']) -> list['MemoryItem']:
    def to_timestamp(value: str) -> float:
        iso_value = value.strip()
        if not iso_value:
            return 0.0

        try:
            return datetime.fromisoformat(iso_value.replace('Z', '+00:00')).timestamp()
        except ValueError:
            return 0.0

    return sorted(
        memories,
        key=lambda item: (
            not item.pinned,
            -to_timestamp(item.updated_at),
            item.title.lower(),
        ),
    )


class MemoryItem(BaseModel):
    id: str
    title: str
    summary: str
    source: str
    updated_at: str
    confidence: str
    kind: Literal['chat', 'preference', 'task', 'profile'] = 'chat'
    storage: Literal['local', 'cloud', 'hybrid'] = 'hybrid'
    pinned: bool = False
    tags: list[str] = Field(default_factory=list)


class MemoryListResponse(BaseModel):
    memories: list[MemoryItem] = Field(default_factory=list)


class MemorySyncRequest(BaseModel):
    items: list[MemoryItem] = Field(default_factory=list)


@router.get('/', response_model=MemoryListResponse)
def list_memories(
    authorization: Optional[str] = Header(default=None),
    query: str = Query(default=''),
    kind: Optional[Literal['chat', 'preference', 'task', 'profile']] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
) -> MemoryListResponse:
    user_id = resolve_authenticated_user_id(authorization)

    with _memory_store_lock:
        memories = list(_memory_store.get(user_id, {}).values())

    normalized_query = query.strip().lower()
    if kind:
        memories = [item for item in memories if item.kind == kind]

    if normalized_query:
        memories = [
            item
            for item in memories
            if (
                normalized_query in item.title.lower()
                or normalized_query in item.summary.lower()
                or normalized_query in item.source.lower()
                or any(normalized_query in tag.lower() for tag in item.tags)
            )
        ]

    sorted_memories = sort_memories(memories)[:limit]
    return MemoryListResponse(memories=sorted_memories)


@router.post('/', response_model=MemoryListResponse)
def sync_memories(
    payload: MemorySyncRequest,
    authorization: Optional[str] = Header(default=None),
) -> MemoryListResponse:
    user_id = resolve_authenticated_user_id(authorization)

    if not payload.items:
        with _memory_store_lock:
            existing = list(_memory_store.get(user_id, {}).values())
        return MemoryListResponse(memories=sort_memories(existing))

    with _memory_store_lock:
        user_store = _memory_store[user_id]
        for item in payload.items[:400]:
            normalized = normalize_memory_item(item)
            user_store[normalized.id] = normalized

        merged = list(user_store.values())

    return MemoryListResponse(memories=sort_memories(merged))
