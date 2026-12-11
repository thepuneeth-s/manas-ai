import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.api.routes.chat import build_augmented_prompt, search_long_term_memories


class ChatMemoryTests(unittest.TestCase):
    @patch('app.api.routes.chat.get_mem0_service')
    @patch('app.api.routes.chat.LangChainService')
    def test_chat_uses_langchain_retrieved_memory(self, langchain_service_class, mem0_service):
        langchain_service = langchain_service_class.return_value
        langchain_service.search.return_value = [
            SimpleNamespace(page_content='Enjoys green tea in the morning.', metadata={'title': 'Favorite drink'}),
        ]
        mem0_service.return_value.enabled = False

        memories = search_long_term_memories('user-a', 'Which drink is a morning favorite?')
        prompt = build_augmented_prompt('What should I drink?', [], relevant_memories=memories)

        langchain_service.search.assert_called_once_with(
            user_id='user-a',
            query='Which drink is a morning favorite?',
            limit=3,
        )
        self.assertIn('Favorite drink: Enjoys green tea in the morning.', prompt)

    @patch('app.api.routes.chat.LangChainService')
    def test_guest_chat_does_not_query_user_memories(self, langchain_service_class):
        self.assertEqual(search_long_term_memories('guest', 'favorite drink'), [])
        langchain_service_class.assert_not_called()


if __name__ == '__main__':
    unittest.main()