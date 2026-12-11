from __future__ import annotations

from typing import Any, Optional

from langchain_core.documents import Document
from langchain_core.retrievers import BaseRetriever

from app.services.memory.chroma_service import ChromaService, get_chroma_service


class UserMemoryRetriever(BaseRetriever):
    chroma_service: Any
    user_id: str
    kind: Optional[str] = None
    limit: int = 5

    def _get_relevant_documents(self, query: str, *, run_manager: Any) -> list[Document]:
        matches = self.chroma_service.search_memories(
            user_id=self.user_id,
            query=query,
            limit=self.limit,
            kind=self.kind,
        )
        return [
            Document(
                page_content=str(match.get('summary') or ''),
                metadata=match,
            )
            for match in matches
        ]


class LangChainService:
    def __init__(self, chroma_service: Optional[ChromaService] = None):
        self._chroma_service = chroma_service or get_chroma_service()

    def search(self, user_id: str, query: str, limit: int = 5, kind: Optional[str] = None) -> list[Document]:
        retriever = UserMemoryRetriever(
            chroma_service=self._chroma_service,
            user_id=user_id,
            limit=limit,
            kind=kind,
        )
        return retriever.invoke(query)
