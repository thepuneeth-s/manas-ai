from __future__ import annotations

import httpx
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.core.config import settings
from app.services.ai.ollama_service import OllamaService

router = APIRouter()


def _normalize_model_id(value: str) -> str:
    return value.strip().lower()


class LocalOllamaStatusResponse(BaseModel):
    ok: bool
    running: bool
    requested_model: str
    model_installed: bool
    available_models: list[str] = Field(default_factory=list)
    detail: str = ''


@router.get('/status', response_model=LocalOllamaStatusResponse)
def local_ollama_status(
    model: str = Query(min_length=1, max_length=120),
) -> LocalOllamaStatusResponse:
    requested_model = model.strip()
    service = OllamaService(
        chat_url=settings.ollama_local_chat_url,
        timeout_seconds=settings.llm_request_timeout_seconds,
    )

    try:
        available_models = service.list_models()
    except httpx.HTTPError:
        return LocalOllamaStatusResponse(
            ok=False,
            running=False,
            requested_model=requested_model,
            model_installed=False,
            available_models=[],
            detail='Local Ollama is not reachable. Start Ollama and ensure it allows this origin (OLLAMA_ORIGINS).',
        )

    installed = _normalize_model_id(requested_model) in {
        _normalize_model_id(name) for name in available_models
    }

    if not installed:
        return LocalOllamaStatusResponse(
            ok=False,
            running=True,
            requested_model=requested_model,
            model_installed=False,
            available_models=available_models,
            detail=f"Selected local model '{requested_model}' is not installed. Pull the model in Ollama, then retry.",
        )

    return LocalOllamaStatusResponse(
        ok=True,
        running=True,
        requested_model=requested_model,
        model_installed=True,
        available_models=available_models,
        detail='Local Ollama is ready.',
    )
