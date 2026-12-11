from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from threading import RLock
from typing import Any, Optional

import chromadb
from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

from app.core.config import settings


class ChromaService:
    def __init__(
        self,
        persist_directory: Optional[str] = None,
        collection_name: Optional[str] = None,
        max_distance: Optional[float] = None,
    ):
        path = Path(persist_directory or settings.chroma_persist_directory).expanduser()
        if not path.is_absolute():
            path = Path(__file__).resolve().parents[3] / path
        path = path.resolve()
        path.mkdir(parents=True, exist_ok=True)
        self._client = chromadb.PersistentClient(path=str(path))
        self._collection = self._client.get_or_create_collection(
            name=collection_name or settings.chroma_collection_name,
            metadata={'hnsw:space': 'cosine'},
            embedding_function=DefaultEmbeddingFunction(),
        )
        self._max_distance = settings.chroma_max_distance if max_distance is None else max_distance
        self._lock = RLock()

    @staticmethod
    def _document_id(user_id: str, memory_id: str) -> str:
        return hashlib.sha256(f'{user_id}\0{memory_id}'.encode('utf-8')).hexdigest()

    @staticmethod
    def _content_hash(record: dict[str, Any]) -> str:
        serialized = json.dumps(record, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(serialized.encode('utf-8')).hexdigest()

    @staticmethod
    def _document_text(record: dict[str, Any]) -> str:
        tags = ', '.join(record.get('tags') or [])
        return '\n'.join((
            f"Title: {record.get('title', '')}",
            f"Summary: {record.get('summary', '')}",
            f"Source: {record.get('source', '')}",
            f'Tags: {tags}',
        ))

    @staticmethod
    def _where(user_id: str, kind: Optional[str] = None) -> dict[str, Any]:
        if kind:
            return {'$and': [{'user_id': user_id}, {'kind': kind}]}
        return {'user_id': user_id}

    @staticmethod
    def _public_record(metadata: Optional[dict[str, Any]]) -> dict[str, Any]:
        if not metadata:
            return {}

        keys = (
            'memory_id', 'title', 'summary', 'source', 'updated_at', 'confidence',
            'kind', 'storage', 'pinned', 'tags',
        )
        record = {key: metadata[key] for key in keys if key in metadata}
        if 'memory_id' in record:
            record['id'] = record.pop('memory_id')
        return record

    def upsert_memories(
        self,
        user_id: str,
        records: list[dict[str, Any]],
        include_unmirrored: bool = False,
    ) -> list[dict[str, Any]]:
        normalized = [dict(record) for record in records[:400] if record.get('id')]
        if not normalized:
            return []

        ids = [self._document_id(user_id, str(record['id'])) for record in normalized]
        with self._lock:
            existing = self._collection.get(ids=ids, include=['metadatas'])
            existing_metadata = dict(zip(existing['ids'], existing.get('metadatas') or []))

            ids_to_write: list[str] = []
            documents: list[str] = []
            metadatas: list[dict[str, Any]] = []
            changed: list[dict[str, Any]] = []

            for document_id, record in zip(ids, normalized):
                previous = existing_metadata.get(document_id) or {}
                content_hash = self._content_hash(record)
                if previous.get('content_hash') == content_hash:
                    if include_unmirrored and not previous.get('mem0_id'):
                        changed_record = dict(record)
                        changed_record['_mem0_id'] = None
                        changed.append(changed_record)
                    continue

                metadata: dict[str, Any] = {
                    'user_id': user_id,
                    'memory_id': str(record['id']),
                    'title': str(record.get('title') or ''),
                    'summary': str(record.get('summary') or ''),
                    'source': str(record.get('source') or ''),
                    'updated_at': str(record.get('updated_at') or ''),
                    'confidence': str(record.get('confidence') or 'Medium'),
                    'kind': str(record.get('kind') or 'chat'),
                    'storage': str(record.get('storage') or 'hybrid'),
                    'pinned': bool(record.get('pinned', False)),
                    'tags': [str(tag) for tag in record.get('tags', []) if tag],
                    'content_hash': content_hash,
                }
                if previous.get('mem0_id'):
                    metadata['mem0_id'] = str(previous['mem0_id'])

                ids_to_write.append(document_id)
                documents.append(self._document_text(record))
                metadatas.append(metadata)
                changed_record = dict(record)
                changed_record['_mem0_id'] = previous.get('mem0_id')
                changed.append(changed_record)

            if ids_to_write:
                self._collection.upsert(ids=ids_to_write, documents=documents, metadatas=metadatas)

        return changed

    def set_mem0_id(self, user_id: str, memory_id: str, mem0_id: str) -> None:
        document_id = self._document_id(user_id, memory_id)
        with self._lock:
            result = self._collection.get(ids=[document_id], include=['metadatas'])
            metadatas = result.get('metadatas') or []
            if not metadatas or not metadatas[0] or metadatas[0].get('user_id') != user_id:
                return

            metadata = dict(metadatas[0])
            metadata['mem0_id'] = mem0_id
            self._collection.update(ids=[document_id], metadatas=[metadata])

    def clear_mem0_id(self, user_id: str, memory_id: str) -> None:
        document_id = self._document_id(user_id, memory_id)
        with self._lock:
            result = self._collection.get(ids=[document_id], include=['metadatas'])
            metadatas = result.get('metadatas') or []
            if not metadatas or not metadatas[0] or metadatas[0].get('user_id') != user_id:
                return

            metadata = dict(metadatas[0])
            metadata['mem0_id'] = ''
            self._collection.update(ids=[document_id], metadatas=[metadata])

    def list_memories(self, user_id: str, limit: int = 200, kind: Optional[str] = None) -> list[dict[str, Any]]:
        with self._lock:
            result = self._collection.get(
                where=self._where(user_id, kind),
                limit=limit,
                include=['metadatas'],
            )

        return [self._public_record(metadata) for metadata in result.get('metadatas') or []]

    def search_memories(
        self,
        user_id: str,
        query: str,
        limit: int = 5,
        kind: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        normalized_query = query.strip()
        if not normalized_query:
            return []

        with self._lock:
            result = self._collection.query(
                query_texts=[normalized_query],
                n_results=max(1, min(limit, 100)),
                where=self._where(user_id, kind),
                include=['metadatas', 'distances'],
            )

        metadata_rows = result.get('metadatas') or [[]]
        distance_rows = result.get('distances') or [[]]
        records: list[dict[str, Any]] = []
        for metadata, distance in zip(metadata_rows[0], distance_rows[0]):
            score_distance = float(distance)
            if score_distance > self._max_distance:
                continue
            record = self._public_record(metadata)
            if record:
                record['distance'] = score_distance
                records.append(record)
        return records


@lru_cache(maxsize=1)
def get_chroma_service() -> ChromaService:
    return ChromaService()
