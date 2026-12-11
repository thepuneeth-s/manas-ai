from dataclasses import dataclass


@dataclass
class Mem0Service:
    api_key: str

    def upsert_memory(self, user_id: str, content: str) -> dict[str, str]:
        return {'user_id': user_id, 'content': content, 'status': 'queued'}
