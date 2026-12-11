from __future__ import annotations

import google.generativeai as genai


class GeminiService:
    def generate_reply(self, prompt: str, model: str, api_key: str) -> str:
        if not api_key.strip():
            raise ValueError('Gemini API key is required.')

        genai.configure(api_key=api_key)
        client = genai.GenerativeModel(model_name=model)
        result = client.generate_content(prompt)

        text = getattr(result, 'text', None)
        if isinstance(text, str) and text.strip():
            return text

        # Fallback extraction for responses where `.text` is empty.
        candidates = getattr(result, 'candidates', None) or []
        for candidate in candidates:
            content = getattr(candidate, 'content', None)
            parts = getattr(content, 'parts', None) or []
            for part in parts:
                part_text = getattr(part, 'text', None)
                if isinstance(part_text, str) and part_text.strip():
                    return part_text

        raise RuntimeError('Gemini returned an empty response.')
