import tempfile
import unittest

from app.services.memory.chroma_service import ChromaService
from app.services.ai.langchain_service import LangChainService


def memory_record(memory_id: str, title: str, summary: str) -> dict[str, object]:
    return {
        'id': memory_id,
        'title': title,
        'summary': summary,
        'source': 'test',
        'updated_at': '2026-12-11T00:00:00Z',
        'confidence': 'High',
        'kind': 'preference',
        'storage': 'hybrid',
        'pinned': False,
        'tags': ['test'],
    }


class ChromaServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_directory = tempfile.TemporaryDirectory()
        self.service = ChromaService(
            persist_directory=self.temp_directory.name,
            collection_name='test_memories',
        )

    def tearDown(self) -> None:
        self.temp_directory.cleanup()

    def test_search_is_semantic_and_scoped_to_user(self) -> None:
        self.service.upsert_memories('user-a', [
            memory_record('tea', 'Favorite drink', 'Enjoys green tea in the morning.'),
        ])
        self.service.upsert_memories('user-b', [
            memory_record('bike', 'Weekend activity', 'Enjoys cycling on mountain trails.'),
        ])

        matches = self.service.search_memories('user-a', 'What beverage does this person enjoy?')
        other_user_matches = self.service.search_memories('user-b', 'What tea does this person prefer?')

        self.assertEqual([item['id'] for item in matches], ['tea'])
        self.assertEqual(other_user_matches, [])

    def test_search_drops_low_relevance_results(self) -> None:
        self.service.upsert_memories('user-a', [
            memory_record('tea', 'Favorite drink', 'Enjoys green tea in the morning.'),
        ])

        matches = self.service.search_memories('user-a', 'quantum mechanics and black holes')

        self.assertEqual(matches, [])

    def test_records_persist_after_reopening_service(self) -> None:
        self.service.upsert_memories('user-a', [
            memory_record('tea', 'Favorite drink', 'Enjoys green tea in the morning.'),
        ])

        reopened = ChromaService(
            persist_directory=self.temp_directory.name,
            collection_name='test_memories',
        )

        self.assertEqual(reopened.list_memories('user-a')[0]['id'], 'tea')

    def test_unchanged_upsert_is_idempotent(self) -> None:
        record = memory_record('tea', 'Favorite drink', 'Enjoys green tea in the morning.')
        self.assertEqual(len(self.service.upsert_memories('user-a', [record])), 1)
        self.assertEqual(self.service.upsert_memories('user-a', [record]), [])
        self.assertEqual(len(self.service.list_memories('user-a')), 1)

    def test_unmirrored_mem0_records_are_retryable(self) -> None:
        record = memory_record('tea', 'Favorite drink', 'Enjoys green tea in the morning.')
        self.service.upsert_memories('user-a', [record])

        self.assertEqual(len(self.service.upsert_memories('user-a', [record], include_unmirrored=True)), 1)
        self.service.set_mem0_id('user-a', 'tea', 'mem0-record')
        self.assertEqual(self.service.upsert_memories('user-a', [record], include_unmirrored=True), [])
        self.service.clear_mem0_id('user-a', 'tea')
        self.assertEqual(len(self.service.upsert_memories('user-a', [record], include_unmirrored=True)), 1)

    def test_langchain_retriever_returns_scoped_documents(self) -> None:
        self.service.upsert_memories('user-a', [
            memory_record('tea', 'Favorite drink', 'Enjoys green tea in the morning.'),
        ])

        documents = LangChainService(self.service).search('user-a', 'Which beverage is a morning favorite?')

        self.assertEqual([document.metadata['id'] for document in documents], ['tea'])


if __name__ == '__main__':
    unittest.main()