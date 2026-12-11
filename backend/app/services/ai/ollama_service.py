from __future__ import annotations

import httpx
from urllib.parse import urlparse, urlunparse


class OllamaService:
    def __init__(self, chat_url: str, api_key: str = '', timeout_seconds: float = 60.0):
        self.chat_url = chat_url
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds

    def generate_reply(self, prompt: str, model: str) -> str:
        headers: dict[str, str] = {
            'Content-Type': 'application/json',
        }

        if self.api_key.strip():
            headers['Authorization'] = f'Bearer {self.api_key.strip()}'

        payload = {
            'model': model,
            'messages': [
                {
                    'role': 'user',
                    'content': prompt,
                }
            ],
            'stream': False,
        }

        with httpx.Client(timeout=self.timeout_seconds) as client:
            response = client.post(self.chat_url, headers=headers, json=payload)
            response.raise_for_status()
            data = response.json()

        # Ollama native shape
        message = data.get('message')
        if isinstance(message, dict):
            content = message.get('content')
            if isinstance(content, str) and content.strip():
                return content

        # Some gateways return `response`
        response_text = data.get('response')
        if isinstance(response_text, str) and response_text.strip():
            return response_text

        # OpenAI-compatible shape
        choices = data.get('choices')
        if isinstance(choices, list) and choices:
            first_choice = choices[0]
            if isinstance(first_choice, dict):
                choice_message = first_choice.get('message')
                if isinstance(choice_message, dict):
                    choice_content = choice_message.get('content')
                    if isinstance(choice_content, str) and choice_content.strip():
                        return choice_content

        raise RuntimeError('Ollama returned an empty response.')

    def _build_tags_url(self) -> str:
        parsed = urlparse(self.chat_url)
        path = parsed.path or '/api/chat'

        if '/api/chat' in path:
            tags_path = path.replace('/api/chat', '/api/tags', 1)
        elif path.endswith('/chat'):
            tags_path = f"{path[:-5]}/tags"
        else:
            tags_path = '/api/tags'

        return urlunparse(parsed._replace(path=tags_path, params='', query='', fragment=''))

    def list_models(self) -> list[str]:
        headers: dict[str, str] = {}
        if self.api_key.strip():
            headers['Authorization'] = f'Bearer {self.api_key.strip()}'

        with httpx.Client(timeout=self.timeout_seconds) as client:
            response = client.get(self._build_tags_url(), headers=headers)
            response.raise_for_status()
            payload = response.json()

        models = payload.get('models') if isinstance(payload, dict) else None
        if not isinstance(models, list):
            return []

        names: list[str] = []
        for model in models:
            if isinstance(model, str):
                compact = model.strip()
                if compact:
                    names.append(compact)
                continue

            if isinstance(model, dict):
                name = model.get('name')
                if isinstance(name, str) and name.strip():
                    names.append(name.strip())

        return names
