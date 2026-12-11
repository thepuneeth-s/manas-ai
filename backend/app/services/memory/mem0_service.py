from __future__ import annotations

from functools import lru_cache
from typing import Any, Optional

from mem0 import MemoryClient

from app.core.config import settings


class Mem0Service:
    def __init__(self, api_key: Optional[str] = None, client: Any = None):
        normalized_key = (api_key if api_key is not None else settings.mem0_api_key).strip()
        self._client = client or (MemoryClient(api_key=normalized_key) if normalized_key else None)

    @property
    def enabled(self) -> bool:
        return self._client is not None

    @staticmethod
    def _content(record: dict[str, Any]) -> str:
        return '\n'.join(part for part in (
            str(record.get('title') or '').strip(),
            str(record.get('summary') or '').strip(),
            f"Tags: {', '.join(str(tag) for tag in record.get('tags', []) if tag)}" if record.get('tags') else '',
        ) if part)

    @staticmethod
    def _result_id(response: Any) -> Optional[str]:
        if not isinstance(response, dict):
            return None

        results = response.get('results')
        if isinstance(results, list):
            for result in results:
                if isinstance(result, dict) and result.get('id'):
                    return str(result['id'])

        return str(response['id']) if response.get('id') else None

    def upsert_memory(self, user_id: str, record: dict[str, Any], existing_id: Optional[str] = None) -> Optional[str]:
        if self._client is None:
            return None

        content = self._content(record)
        metadata = {
            'local_memory_id': str(record.get('id') or ''),
            'kind': str(record.get('kind') or 'chat'),
            'source': str(record.get('source') or ''),
        }
        if existing_id:
            response = self._client.update(existing_id, text=content, metadata=metadata)
            return self._result_id(response) or existing_id

        response = self._client.add(
            content,
            user_id=user_id,
            infer=False,
            metadata=metadata,
        )
        return self._result_id(response)

    def search_memories(self, user_id: str, query: str, limit: int = 5) -> list[dict[str, Any]]:
        if self._client is None or not query.strip():
            return []

        response = self._client.search(
            query,
            filters={'user_id': user_id},
            top_k=max(1, min(limit, 20)),
        )
        results = response.get('results', []) if isinstance(response, dict) else []
        return [result for result in results if isinstance(result, dict)]


@lru_cache(maxsize=1)
def get_mem0_service() -> Mem0Service:
    return Mem0Service()
