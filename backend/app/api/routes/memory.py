from __future__ import annotations

from datetime import datetime
import hashlib
import logging
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app.db.supabase import get_supabase_user_from_token
from app.services.memory.chroma_service import ChromaService, get_chroma_service
from app.services.memory.mem0_service import Mem0Service, get_mem0_service

router = APIRouter()
logger = logging.getLogger(__name__)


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
    query: str = Query(default='', max_length=200),
    kind: Optional[Literal['chat', 'preference', 'task', 'profile']] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
) -> MemoryListResponse:
    user_id = resolve_authenticated_user_id(authorization)
    chroma_service = get_chroma_service()

    normalized_query = query.strip()
    if normalized_query:
        records = chroma_service.search_memories(user_id, normalized_query, limit=limit, kind=kind)
        mem0_service = get_mem0_service()
        if mem0_service.enabled:
            try:
                memories_by_id = {
                    str(record.get('id')): record
                    for record in chroma_service.list_memories(user_id, limit=500)
                }
                result_ids = {str(record.get('id')) for record in records}
                for result in mem0_service.search_memories(user_id, normalized_query, limit=limit):
                    metadata = result.get('metadata') if isinstance(result.get('metadata'), dict) else {}
                    memory_id = str(metadata.get('local_memory_id') or result.get('id') or '')
                    result_kind = str(metadata.get('kind') or 'chat')
                    if not memory_id or memory_id in result_ids or (kind and result_kind != kind):
                        continue

                    local_record = memories_by_id.get(memory_id)
                    if local_record and (kind is None or local_record.get('kind') == kind):
                        records.append(local_record)
                        result_ids.add(memory_id)
                        continue

                    content = str(result.get('memory') or result.get('text') or '').strip()
                    if not content:
                        continue
                    records.append({
                        'id': memory_id,
                        'title': content[:160],
                        'summary': content[:600],
                        'source': 'Mem0',
                        'updated_at': str(result.get('updated_at') or 'just now'),
                        'confidence': 'Medium',
                        'kind': result_kind,
                        'storage': 'cloud',
                        'pinned': False,
                        'tags': [],
                    })
                    result_ids.add(memory_id)
            except Exception:
                logger.exception('Mem0 search failed; returning local Chroma results')

        memories = [normalize_memory_item(MemoryItem(**record)) for record in records[:limit]]
        return MemoryListResponse(memories=memories)

    records = chroma_service.list_memories(user_id, limit=limit, kind=kind)
    memories = [normalize_memory_item(MemoryItem(**record)) for record in records]
    return MemoryListResponse(memories=sort_memories(memories))


def sync_memories_to_mem0(
    user_id: str,
    records: list[dict],
    chroma_service: ChromaService,
    mem0_service: Mem0Service,
) -> None:
    for record in records:
        try:
            mem0_id = mem0_service.upsert_memory(
                user_id,
                record,
                existing_id=record.get('_mem0_id'),
            )
            if mem0_id:
                chroma_service.set_mem0_id(user_id, str(record['id']), mem0_id)
        except Exception:
            chroma_service.clear_mem0_id(user_id, str(record.get('id') or ''))
            logger.exception('Mem0 sync failed for memory id=%s', record.get('id'))


@router.post('/', response_model=MemoryListResponse)
def sync_memories(
    payload: MemorySyncRequest,
    background_tasks: BackgroundTasks,
    authorization: Optional[str] = Header(default=None),
) -> MemoryListResponse:
    user_id = resolve_authenticated_user_id(authorization)
    chroma_service = get_chroma_service()
    mem0_service = get_mem0_service()
    records = [item.model_dump() for item in payload.items[:400]]
    changed_records = chroma_service.upsert_memories(
        user_id,
        records,
        include_unmirrored=mem0_service.enabled,
    )

    if changed_records and mem0_service.enabled:
        background_tasks.add_task(
            sync_memories_to_mem0,
            user_id,
            changed_records,
            chroma_service,
            mem0_service,
        )

    stored = chroma_service.list_memories(user_id, limit=500)
    memories = [normalize_memory_item(MemoryItem(**record)) for record in stored]
    return MemoryListResponse(memories=sort_memories(memories))
