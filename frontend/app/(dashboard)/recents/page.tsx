'use client';

import { History, MessageCircle, Search, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatedChatTitle } from '@/components/chat/AnimatedChatTitle';
import { ChatActionsMenu } from '@/components/chat/ChatActionsMenu';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { useProjects } from '@/hooks/useProjects';
import {
  conversationStorageKey,
  loadRecentChatTitles,
  loadStoredConversations,
  recentSeedKey,
  recentStorageKey,
  removeStoredConversationById,
  renameStoredConversationById,
  toChatSlug,
} from '@/lib/chatHistory';
import { MANAS_LOCAL_DATA_UPDATED_EVENT } from '@/lib/localDataEvents';
import { useUserStore } from '@/store/userStore';

type ChatHistoryItem = {
  id: string;
  title: string;
  isStored: boolean;
};

export default function RecentsPage() {
  const userId = useUserStore((state) => state.userId);
  const { projectOptions, addProjectConversation } = useProjects();
  const [chatHistory, setChatHistory] = useState<ChatHistoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState('');
  const [highlightedChatId, setHighlightedChatId] = useState<string | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);
  const previousTopChatIdRef = useRef<string | null>(null);

  const recentChatsStorageKey = useMemo(() => recentStorageKey(userId), [userId]);
  const recentChatsSeedKey = useMemo(() => recentSeedKey(userId), [userId]);
  const conversationsStorageKey = useMemo(() => conversationStorageKey(userId), [userId]);

  const buildChatHistoryItems = useCallback((): ChatHistoryItem[] => {
    const storedConversations = loadStoredConversations(userId);
    if (storedConversations.length > 0) {
      return storedConversations.map((conversation) => ({
        id: conversation.id,
        title: conversation.title,
        isStored: true,
      }));
    }

    return loadRecentChatTitles(userId).map((title, index) => ({
      id: `legacy-${toChatSlug(title)}-${index}`,
      title,
      isStored: false,
    }));
  }, [userId]);

  useEffect(() => {
    setOrigin(window.location.origin);

    const hydrateRecents = () => {
      try {
        setChatHistory(buildChatHistoryItems());
      } catch {
        setChatHistory([]);
      }
    };

    hydrateRecents();

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === recentChatsStorageKey || event.key === recentChatsSeedKey || event.key === conversationsStorageKey) {
        hydrateRecents();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      const key = customEvent.detail?.key;
      if (!key || key === recentChatsStorageKey || key === recentChatsSeedKey || key === conversationsStorageKey) {
        hydrateRecents();
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    };
  }, [buildChatHistoryItems, conversationsStorageKey, recentChatsSeedKey, recentChatsStorageKey, userId]);

  useEffect(() => {
    if (chatHistory.length === 0) {
      previousTopChatIdRef.current = null;
      return;
    }

    const topChatId = chatHistory[0]?.id;
    if (topChatId && previousTopChatIdRef.current && previousTopChatIdRef.current !== topChatId) {
      setHighlightedChatId(topChatId);

      if (highlightTimeoutRef.current) {
        window.clearTimeout(highlightTimeoutRef.current);
      }

      highlightTimeoutRef.current = window.setTimeout(() => {
        setHighlightedChatId(null);
      }, 2200);
    }

    previousTopChatIdRef.current = topChatId || null;
  }, [chatHistory]);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredChats = normalizedQuery
    ? chatHistory.filter((chat) => chat.title.toLowerCase().includes(normalizedQuery))
    : chatHistory;

  const removeRecentChat = (chat: ChatHistoryItem) => {
    if (chat.isStored) {
      const removedFromConversations = removeStoredConversationById(userId, chat.id);
      if (removedFromConversations) {
        setChatHistory(buildChatHistoryItems());
      }
      return;
    }

    const nextChats = chatHistory.filter((item) => item.id !== chat.id);
    setChatHistory(nextChats);
    const nextLegacyTitles = nextChats.map((item) => item.title);
    window.localStorage.setItem(recentChatsStorageKey, JSON.stringify(nextLegacyTitles));
  };

  const renameRecentChat = (chat: ChatHistoryItem, nextTitle: string) => {
    if (chat.isStored) {
      const renamedInConversations = renameStoredConversationById(userId, chat.id, nextTitle);
      if (renamedInConversations) {
        setChatHistory(buildChatHistoryItems());
        return true;
      }

      return false;
    }

    const normalizedTitle = nextTitle.trim();
    if (!normalizedTitle) {
      return false;
    }

    const index = chatHistory.findIndex((item) => item.id === chat.id);
    if (index < 0) {
      return false;
    }

    const nextChats = [...chatHistory];
    nextChats[index] = {
      ...nextChats[index],
      title: normalizedTitle,
    };
    setChatHistory(nextChats);
    const nextLegacyTitles = nextChats.map((item) => item.title);
    window.localStorage.setItem(recentChatsStorageKey, JSON.stringify(nextLegacyTitles));
    return true;
  };

  const moveRecentChatToProject = (chat: ChatHistoryItem, projectId: string) => {
    const createdConversation = addProjectConversation(projectId, chat.title);
    if (!createdConversation) {
      return false;
    }

    removeRecentChat(chat);
    return true;
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="chats" />

        <main className="flex flex-1 px-4 pb-6 pt-20 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
            <header className="relative overflow-hidden rounded-3xl border border-cyan-300/20 bg-[radial-gradient(circle_at_86%_14%,rgba(34,211,238,0.2),transparent_42%),radial-gradient(circle_at_14%_86%,rgba(14,165,233,0.16),transparent_46%),linear-gradient(180deg,rgba(17,20,28,0.96),rgba(11,13,18,0.98))] p-6 shadow-[0_24px_80px_rgba(2,6,23,0.42)] sm:p-7">
              <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-200/85">Conversation Archive</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight text-white sm:text-4xl">Chat History</h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-300/90 sm:text-base">
                    Browse all previous chats and search instantly by keywords.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-100">
                  <Sparkles className="h-4 w-4" />
                  {chatHistory.length} Total Chats
                </div>
              </div>
            </header>

            <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-white sm:text-xl">
                  <History className="h-5 w-5 text-cyan-300" />
                  All Chats
                </h2>
              </div>

              <div className="relative mb-4">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search chat history..."
                  className="w-full rounded-xl border border-white/10 bg-[#151a25] py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-300/35"
                  aria-label="Search chats"
                />
              </div>

              {chatHistory.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#141b28] px-4 py-5 text-sm text-slate-300">
                  No chats found yet.
                </div>
              ) : filteredChats.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#141b28] px-4 py-5 text-sm text-slate-300">
                  No chats match your search.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {filteredChats.map((chat, index) => (
                    <li
                      key={chat.id || `${chat.title}-${index}`}
                      className={[
                        'group relative rounded-2xl border border-white/10 bg-[#141b28] transition hover:border-cyan-300/30 hover:bg-[#172031]',
                        highlightedChatId === chat.id ? 'border-cyan-300/40 bg-cyan-400/10 shadow-[0_0_0_1px_rgba(34,211,238,0.25)]' : '',
                      ].join(' ')}
                    >
                      <Link href={chat.isStored ? `/recents/${chat.id}` : `/recents/${toChatSlug(chat.title)}`} className="flex items-start justify-between gap-3 px-3.5 py-3 pr-12">
                        <div className="min-w-0">
                          <AnimatedChatTitle title={chat.title} className="truncate text-sm font-semibold text-white sm:text-base" />
                          <p className="mt-1 text-xs text-slate-400">Recent conversation topic</p>
                        </div>
                        <MessageCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-cyan-300" />
                      </Link>
                      <div className="absolute right-2 top-1/2 -translate-y-1/2">
                        <ChatActionsMenu
                          chatTitle={chat.title}
                          shareUrl={origin ? `${origin}${chat.isStored ? `/recents/${chat.id}` : `/recents/${toChatSlug(chat.title)}`}` : (chat.isStored ? `/recents/${chat.id}` : `/recents/${toChatSlug(chat.title)}`)}
                          projectOptions={projectOptions}
                          triggerOnHover
                          onRename={(nextTitle) => renameRecentChat(chat, nextTitle)}
                          onDelete={() => removeRecentChat(chat)}
                          onMoveToProject={(projectId) => moveRecentChatToProject(chat, projectId)}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </section>
        </main>
      </div>
    </div>
  );
}
