import unittest
from unittest.mock import Mock

from app.services.memory.mem0_service import Mem0Service


class Mem0ServiceTests(unittest.TestCase):
    def test_mem0_is_disabled_without_api_key(self) -> None:
        service = Mem0Service(api_key='')

        self.assertFalse(service.enabled)
        self.assertEqual(service.search_memories('user-a', 'green tea'), [])
        self.assertIsNone(service.upsert_memory('user-a', {'id': 'tea', 'summary': 'Green tea'}))

    def test_add_update_and_search_are_user_scoped(self) -> None:
        client = Mock()
        client.add.return_value = {'results': [{'id': 'mem0-record'}]}
        client.update.return_value = {'id': 'mem0-record'}
        client.search.return_value = {'results': [{'id': 'mem0-record', 'memory': 'Likes green tea.'}]}
        service = Mem0Service(api_key='test-key', client=client)
        record = {
            'id': 'tea',
            'title': 'Favorite drink',
            'summary': 'Likes green tea.',
            'kind': 'preference',
        }

        memory_id = service.upsert_memory('user-a', record)
        updated_id = service.upsert_memory('user-a', record, existing_id=memory_id)
        matches = service.search_memories('user-a', 'favorite drink', limit=3)

        self.assertEqual(memory_id, 'mem0-record')
        self.assertEqual(updated_id, 'mem0-record')
        client.add.assert_called_once()
        client.update.assert_called_once_with(
            'mem0-record',
            text='Favorite drink\nLikes green tea.',
            metadata={'local_memory_id': 'tea', 'kind': 'preference', 'source': ''},
        )
        client.search.assert_called_once_with(
            'favorite drink',
            filters={'user_id': 'user-a'},
            top_k=3,
        )
        self.assertEqual(matches[0]['memory'], 'Likes green tea.')


if __name__ == '__main__':
    unittest.main()