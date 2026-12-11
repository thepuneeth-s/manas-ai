import tempfile
import unittest
from unittest.mock import Mock, patch

from fastapi import BackgroundTasks

from app.api.routes import memory as memory_routes
from app.api.routes.memory import MemoryItem, MemorySyncRequest, sync_memories_to_mem0
from app.services.memory.chroma_service import ChromaService
from app.services.memory.mem0_service import Mem0Service


class MemoryApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_directory = tempfile.TemporaryDirectory()
        self.chroma_service = ChromaService(
            persist_directory=self.temp_directory.name,
            collection_name='memory_api_tests',
        )
        self.patches = [
            patch.object(memory_routes, 'get_chroma_service', return_value=self.chroma_service),
            patch.object(memory_routes, 'get_mem0_service', return_value=Mem0Service()),
            patch.object(memory_routes, 'resolve_authenticated_user_id', return_value='user-a'),
        ]
        for active_patch in self.patches:
            active_patch.start()

    def tearDown(self) -> None:
        for active_patch in reversed(self.patches):
            active_patch.stop()
        self.temp_directory.cleanup()

    def test_sync_persists_records_and_get_query_is_semantic(self) -> None:
        item = MemoryItem(
            id='tea',
            title='Favorite drink',
            summary='Enjoys green tea in the morning.',
            source='profile',
            updated_at='2026-12-11T00:00:00Z',
            confidence='High',
            kind='preference',
            tags=['drink'],
        )

        synced = memory_routes.sync_memories(
            MemorySyncRequest(items=[item]),
            BackgroundTasks(),
            authorization='Bearer test-token',
        )
        searched = memory_routes.list_memories(
            authorization='Bearer test-token',
            query='Which beverage does the user like in the morning?',
            kind=None,
            limit=5,
        )

        self.assertEqual([memory.id for memory in synced.memories], ['tea'])
        self.assertEqual([memory.id for memory in searched.memories], ['tea'])

    def test_mem0_sync_stores_the_remote_id_for_updates(self) -> None:
        record = {
            'id': 'tea',
            'title': 'Favorite drink',
            'summary': 'Enjoys green tea in the morning.',
            'source': 'profile',
            'updated_at': '2026-12-11T00:00:00Z',
            'confidence': 'High',
            'kind': 'preference',
            'storage': 'hybrid',
            'pinned': False,
            'tags': ['drink'],
        }
        self.chroma_service.upsert_memories('user-a', [record])
        mem0_service = Mock()
        mem0_service.upsert_memory.return_value = 'mem0-record'

        sync_memories_to_mem0('user-a', [record], self.chroma_service, mem0_service)

        self.assertEqual(self.chroma_service.upsert_memories('user-a', [record], include_unmirrored=True), [])
        mem0_service.upsert_memory.assert_called_once_with('user-a', record, existing_id=None)


if __name__ == '__main__':
    unittest.main()