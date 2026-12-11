'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Archive, BellRing, Box, BrainCircuit, ChevronDown, LayoutGrid, LogIn, LogOut, MessageCircle, Plus, Search, Settings2, User, UserRound } from 'lucide-react';
import { ChatActionsMenu } from '@/components/chat/ChatActionsMenu';
import { AnimatedChatTitle } from '@/components/chat/AnimatedChatTitle';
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
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { useUserStore } from '@/store/userStore';

type ChatHistoryItem = {
  id: string;
  title: string;
  isStored: boolean;
};

type SidebarSection = 'new' | 'search' | 'customize' | 'chats' | 'projects' | 'memories' | 'dashboard' | 'reminders';

type ChatSidebarProps = {
  activeSection?: SidebarSection;
  mobileToggleOffset?: 'default' | 'below-chat-header';
  onNewChat?: () => void;
};

type SidebarItemProps = {
  href: string;
  label: string;
  icon: ReactNode;
  section: SidebarSection;
  activeSection?: SidebarSection;
  shortcut?: string;
  muted?: boolean;
  badge?: string;
  collapsed: boolean;
  featured?: boolean;
  featuredVariant?: 'memory' | 'dashboard' | 'reminders';
  onClick?: () => void;
};

function SidebarPanelGlyph({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={className}>
      <path d="M16.5 4A1.5 1.5 0 0 1 18 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 2 14.5v-9A1.5 1.5 0 0 1 3.5 4zM7 15h9.5a.5.5 0 0 0 .5-.5v-9a.5.5 0 0 0-.5-.5H7zM3.5 5a.5.5 0 0 0-.5.5v9a.5.5 0 0 0 .5.5H6V5z" />
    </svg>
  );
}

function ConnectorsGlyph({ className }: { className?: string }) {
  return <Box className={cn('h-5 w-5 text-white/85', className)} />;
}

function SidebarToggleGlyph({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return (
      <div className="size-4 flex items-center justify-center" style={{ width: 20, height: 20 }}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="transition text-white/85 group-hover:text-white" style={{ flexShrink: 0 }}>
          <path d="M16.5 3a.5.5 0 0 1 .5.5v13l-.01.1a.5.5 0 0 1-.98 0l-.01-.1v-13a.5.5 0 0 1 .5-.5M8.128 5.165a.5.5 0 0 1 .625-.097l.082.06 5 4.5a.5.5 0 0 1 .07.666l-.07.078-5 4.5a.501.501 0 0 1-.67-.744l4.031-3.628H3.5a.5.5 0 0 1 0-1h8.696L8.165 5.872l-.067-.075a.5.5 0 0 1 .03-.632" />
        </svg>
      </div>
    );
  }

  return (
    <div className="size-4 flex items-center justify-center" style={{ width: 20, height: 20 }}>
      <SidebarPanelGlyph className="transition text-white/65 group-hover:text-white" />
    </div>
  );
}

function SidebarItem({ href, label, icon, section, activeSection, shortcut, muted = false, badge, collapsed, featured = false, featuredVariant = 'memory', onClick }: SidebarItemProps) {
  const active = section === activeSection && section !== 'new';

  const featuredBaseClass =
    featuredVariant === 'dashboard'
      ? 'border border-indigo-300/15 bg-[linear-gradient(90deg,rgba(99,102,241,0.2),rgba(59,130,246,0.1),rgba(255,255,255,0.02))] text-white/90 hover:border-indigo-200/30 hover:bg-[linear-gradient(90deg,rgba(99,102,241,0.26),rgba(59,130,246,0.14),rgba(255,255,255,0.04))] hover:text-white'
      : featuredVariant === 'reminders'
        ? 'border border-sky-300/15 bg-[linear-gradient(90deg,rgba(34,197,94,0.18),rgba(6,182,212,0.11),rgba(255,255,255,0.02))] text-white/90 hover:border-emerald-200/30 hover:bg-[linear-gradient(90deg,rgba(34,197,94,0.24),rgba(6,182,212,0.15),rgba(255,255,255,0.04))] hover:text-white'
        : 'border border-cyan-300/15 bg-[linear-gradient(90deg,rgba(34,211,238,0.14),rgba(59,130,246,0.08),rgba(255,255,255,0.02))] text-white/90 hover:border-cyan-200/25 hover:bg-[linear-gradient(90deg,rgba(34,211,238,0.18),rgba(59,130,246,0.12),rgba(255,255,255,0.04))] hover:text-white';

  const featuredActiveClass =
    featuredVariant === 'dashboard'
      ? 'bg-[linear-gradient(90deg,rgba(99,102,241,0.3),rgba(59,130,246,0.16),rgba(255,255,255,0.05))] text-white'
      : featuredVariant === 'reminders'
        ? 'bg-[linear-gradient(90deg,rgba(34,197,94,0.28),rgba(6,182,212,0.16),rgba(255,255,255,0.05))] text-white'
        : 'bg-[linear-gradient(90deg,rgba(34,211,238,0.2),rgba(59,130,246,0.14),rgba(255,255,255,0.04))] text-white';

  const featuredIconClass =
    featuredVariant === 'dashboard'
      ? 'rounded-md bg-indigo-400/15 text-indigo-200 ring-1 ring-indigo-300/20'
      : featuredVariant === 'reminders'
        ? 'rounded-md bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/20'
        : 'rounded-md bg-white/10 text-cyan-200 ring-1 ring-cyan-300/15';

  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        'group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition',
        featured
          ? featuredBaseClass
          : muted ? 'text-white/35 hover:bg-white/[0.03] hover:text-white/45' : 'text-white/80 hover:bg-white/[0.07] hover:text-white',
        active && !muted ? (featured ? featuredActiveClass : 'bg-white/[0.1] text-white') : '',
        collapsed ? 'justify-center px-0' : '',
      )}
      aria-label={label}
      title={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
    >
      <span className={cn('flex h-5 w-5 items-center justify-center', featured ? featuredIconClass : '')}>{icon}</span>
      <span className={cn('min-w-0 flex-1 truncate transition-opacity duration-150', collapsed ? 'opacity-0 pointer-events-none w-0' : 'opacity-100')}>{label}</span>
      {!collapsed && shortcut ? <span className="opacity-0 text-[11px] text-white/35 transition group-hover:opacity-100">{shortcut}</span> : null}
      {!collapsed && badge ? <span className="rounded-full border border-cyan-300/30 px-2 py-[1px] text-[11px] text-cyan-200/90">{badge}</span> : null}
      {collapsed ? (
        <span className="pointer-events-none absolute left-[calc(100%+0.55rem)] top-1/2 z-[70] -translate-y-1/2 whitespace-nowrap rounded-md border border-white/15 bg-[#10141c]/95 px-2 py-1 text-xs text-white/95 opacity-0 shadow-lg transition duration-150 group-hover:opacity-100">
          {label}
        </span>
      ) : null}
    </Link>
  );
}

export function ChatSidebar({ activeSection, mobileToggleOffset = 'default', onNewChat }: ChatSidebarProps) {
  const router = useRouter();
  const userId = useUserStore((state) => state.userId);
  const setUserId = useUserStore((state) => state.setUserId);
  const { projectOptions, addProjectConversation } = useProjects();
  const fallbackName = userId?.split('@')[0] || '';
  const isLoggedIn = Boolean(userId);

  const recentChatsStorageKey = useMemo(() => recentStorageKey(userId), [userId]);
  const recentChatsSeedKey = useMemo(() => recentSeedKey(userId), [userId]);
  const conversationsStorageKey = useMemo(() => conversationStorageKey(userId), [userId]);
  const profileStorageKey = useMemo(() => `manas:profile:${userId ?? 'guest'}`, [userId]);

  const [recentChats, setRecentChats] = useState<ChatHistoryItem[]>([]);
  const [chatSearchQuery, setChatSearchQuery] = useState<string>('');
  const [profileName, setProfileName] = useState<string>(fallbackName);
  const [profilePlan, setProfilePlan] = useState<string>('');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string>('');
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [origin, setOrigin] = useState<string>('');
  const [isDesktop, setIsDesktop] = useState<boolean>(true);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [highlightedChatId, setHighlightedChatId] = useState<string | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const chatListRef = useRef<HTMLDivElement>(null);
  const highlightTimeoutRef = useRef<number | null>(null);
  const previousTopChatIdRef = useRef<string | null>(null);

  const collapsed = isDesktop ? desktopCollapsed : !mobileOpen;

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
    const hydrateSidebarData = () => {
      try {
        setRecentChats(buildChatHistoryItems());

        const rawProfile = window.localStorage.getItem(profileStorageKey);
        if (rawProfile) {
          const parsed = JSON.parse(rawProfile) as { name?: string; plan?: string; avatarUrl?: string };
          setProfileName(parsed.name || fallbackName);
          setProfilePlan(parsed.plan || '');
          setProfileAvatarUrl(parsed.avatarUrl || '');
        } else {
          setProfileName(fallbackName);
          setProfilePlan('');
          setProfileAvatarUrl('');
        }

      } catch {
        setRecentChats([]);
        setProfileName(fallbackName);
        setProfilePlan('');
        setProfileAvatarUrl('');
      }
    };

    hydrateSidebarData();

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === recentChatsStorageKey || event.key === recentChatsSeedKey || event.key === conversationsStorageKey || event.key === profileStorageKey) {
        hydrateSidebarData();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      const key = customEvent.detail?.key;
      if (!key || key === recentChatsStorageKey || key === recentChatsSeedKey || key === conversationsStorageKey || key === profileStorageKey) {
        hydrateSidebarData();
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    };
  }, [buildChatHistoryItems, conversationsStorageKey, fallbackName, profileStorageKey, recentChatsSeedKey, recentChatsStorageKey, userId]);

  useEffect(() => {
    setOrigin(window.location.origin);

    const mediaQuery = window.matchMedia('(min-width: 1024px)');

    const applyViewportState = (matchesDesktop: boolean) => {
      setIsDesktop(matchesDesktop);
      if (matchesDesktop) {
        setDesktopCollapsed(false); // desktop defaults open
        setMobileOpen(false);
      } else {
        setMobileOpen(false); // mobile/tablet defaults closed
      }
    };

    applyViewportState(mediaQuery.matches);

    const handleViewportChange = (event: MediaQueryListEvent) => {
      applyViewportState(event.matches);
    };

    mediaQuery.addEventListener('change', handleViewportChange);
    return () => mediaQuery.removeEventListener('change', handleViewportChange);
  }, []);

  useEffect(() => {
    if (recentChats.length === 0) {
      previousTopChatIdRef.current = null;
      return;
    }

    const topChatId = recentChats[0]?.id;
    if (topChatId && previousTopChatIdRef.current && previousTopChatIdRef.current !== topChatId) {
      setHighlightedChatId(topChatId);
      chatListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

      if (highlightTimeoutRef.current) {
        window.clearTimeout(highlightTimeoutRef.current);
      }

      highlightTimeoutRef.current = window.setTimeout(() => {
        setHighlightedChatId(null);
      }, 2200);
    }

    previousTopChatIdRef.current = topChatId || null;
  }, [recentChats]);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!profileMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [profileMenuOpen]);

  const toggleCollapsed = () => {
    if (isDesktop) {
      setDesktopCollapsed((prev) => !prev);
    } else {
      setMobileOpen((prev) => !prev);
    }
  };

  const desktopSidebarWidthClass = collapsed ? 'w-[72px]' : 'w-[305px]';
  const normalizedChatSearch = chatSearchQuery.trim().toLowerCase();
  const filteredChats = normalizedChatSearch
    ? recentChats.filter((chat) => chat.title.toLowerCase().includes(normalizedChatSearch))
    : recentChats;

  const removeRecentChat = (chat: ChatHistoryItem) => {
    if (chat.isStored) {
      const removedFromConversations = removeStoredConversationById(userId, chat.id);
      if (removedFromConversations) {
        setRecentChats(buildChatHistoryItems());
      }
      return;
    }

    const nextChats = recentChats.filter((item) => item.id !== chat.id);
    setRecentChats(nextChats);
    const nextLegacyTitles = nextChats.map((item) => item.title);
    window.localStorage.setItem(recentChatsStorageKey, JSON.stringify(nextLegacyTitles));
  };

  const renameRecentChat = (chat: ChatHistoryItem, nextTitle: string) => {
    if (chat.isStored) {
      const renamedInConversations = renameStoredConversationById(userId, chat.id, nextTitle);
      if (renamedInConversations) {
        setRecentChats(buildChatHistoryItems());
        return true;
      }

      return false;
    }

    const normalizedTitle = nextTitle.trim();
    if (!normalizedTitle) {
      return false;
    }

    const index = recentChats.findIndex((item) => item.id === chat.id);
    if (index < 0) {
      return false;
    }

    const nextChats = [...recentChats];
    nextChats[index] = {
      ...nextChats[index],
      title: normalizedTitle,
    };
    setRecentChats(nextChats);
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

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);

    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch {
      // Continue local logout even when remote sign-out fails.
    }

    setUserId(null);
    setProfileMenuOpen(false);
    router.push('/login');
    setIsLoggingOut(false);
  };

  return (
    <>
      {!isDesktop && mobileOpen ? (
        <button
          type="button"
          aria-label="Close sidebar overlay"
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      {!isDesktop && !mobileOpen ? (
        <button
          type="button"
          data-testid="pin-sidebar-toggle"
          aria-label="Open sidebar"
          title="Open sidebar"
          aria-pressed="false"
          onClick={toggleCollapsed}
          className="fixed z-50 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#121316]/90 text-white/90 shadow-[0_10px_24px_rgba(0,0,0,0.45)] transition hover:bg-[#171a20]"
          style={{
            top: mobileToggleOffset === 'below-chat-header'
              ? 'max(5.25rem, calc(env(safe-area-inset-top) + 4.5rem))'
              : 'max(0.75rem, env(safe-area-inset-top))',
            left: 'max(0.75rem, env(safe-area-inset-left))',
          }}
        >
          <SidebarToggleGlyph collapsed={true} />
        </button>
      ) : null}

      {isDesktop ? <div className={cn('flex-shrink-0 transition-[width] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]', desktopSidebarWidthClass)} aria-hidden="true" /> : null}

      <aside
        className={cn(
          'flex h-screen flex-col bg-gradient-to-b from-[#17181a]/90 via-[#141517]/92 to-[#101112]/94 backdrop-blur-xl transition-[width] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
          isDesktop ? 'fixed inset-y-0 z-40 flex-shrink-0 border-r border-white/10' : 'fixed inset-y-0 left-0 z-40 overflow-hidden border-r border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.55)]',
          isDesktop ? desktopSidebarWidthClass : (mobileOpen ? 'w-[305px]' : 'w-0 border-r-0'),
        )}
        style={isDesktop ? { left: 'max(0px, calc((100vw - 1440px) / 2))' } : undefined}
        aria-label="Sidebar"
      >
      <div
        className={cn(
          'relative flex w-full items-center',
          collapsed ? 'justify-center p-2 pt-2' : 'justify-between px-5 pb-3 pt-4',
        )}
        style={!isDesktop ? { paddingTop: 'max(1rem, calc(env(safe-area-inset-top) + 0.5rem))' } : undefined}
      >
        {!collapsed ? <h1 className="sirin-stencil-regular text-[34px] leading-none tracking-[0.08em] text-white/95">Manas</h1> : null}
        {isDesktop || mobileOpen ? (
          <button
            className="group inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-white/80 transition hover:bg-white/[0.06] lg:h-8 lg:w-8"
            type="button"
            data-testid="pin-sidebar-toggle"
            aria-label={collapsed ? 'Open sidebar' : 'Close sidebar'}
            title={collapsed ? 'Open sidebar' : 'Close sidebar'}
            aria-pressed={!collapsed}
            onClick={toggleCollapsed}
          >
            <SidebarToggleGlyph collapsed={collapsed} />
          </button>
        ) : null}
      </div>

      <div className={cn('flex min-h-0 flex-1 flex-col overflow-visible transition-opacity', collapsed ? 'opacity-90' : 'opacity-100')} aria-hidden={false}>
        <div className="flex flex-col gap-px pt-2 px-2">
          <SidebarItem
            href="/home"
            label="New chat"
            section="new"
            activeSection={activeSection}
            collapsed={collapsed}
            onClick={onNewChat}
            icon={
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 transition group-hover:scale-105 group-hover:bg-white/20">
                <Plus className="h-4 w-4" />
              </span>
            }
          />
          <SidebarItem href="/customize" label="Connectors" section="customize" activeSection={activeSection} collapsed={collapsed} icon={<ConnectorsGlyph />} />
        </div>

        <div className="mt-3 border-t border-white/10 px-2 pt-3">
          <div className="flex flex-col gap-px">
            <SidebarItem href="/recents" label="Chats" section="chats" activeSection={activeSection} collapsed={collapsed} icon={<MessageCircle className="h-5 w-5" />} />
            <SidebarItem href="/projects" label="Projects" section="projects" activeSection={activeSection} collapsed={collapsed} icon={<Archive className="h-5 w-5" />} />
          </div>

          <div className="mt-1.5 flex flex-col gap-1.5 px-0.5">
            <SidebarItem
              href="/memories"
              label="Memory"
              section="memories"
              activeSection={activeSection}
              collapsed={collapsed}
              featured
              featuredVariant="memory"
              icon={<BrainCircuit className="h-5 w-5" />}
            />
            <SidebarItem
              href="/dashboard"
              label="Dashboard"
              section="dashboard"
              activeSection={activeSection}
              collapsed={collapsed}
              featured
              featuredVariant="dashboard"
              icon={<LayoutGrid className="h-5 w-5" />}
            />
            <SidebarItem
              href="/reminders"
              label="Reminders"
              section="reminders"
              activeSection={activeSection}
              collapsed={collapsed}
              featured
              featuredVariant="reminders"
              icon={<BellRing className="h-5 w-5" />}
            />
          </div>
        </div>

        <div
          ref={chatListRef}
          className={cn('mt-3 min-h-0 flex-1 flex-col overflow-y-auto border-t border-white/5 px-2 pb-4', collapsed ? 'hidden' : 'flex')}
        >
          <h2 className="px-3 pb-2 pt-4 text-xs tracking-wide text-white/45">Chat History</h2>

          <div className="relative px-2 pb-2">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              value={chatSearchQuery}
              onChange={(event) => setChatSearchQuery(event.target.value)}
              placeholder="Search chats..."
              className="w-full rounded-lg border border-white/10 bg-white/[0.03] py-2 pl-8 pr-2 text-xs text-white/85 placeholder:text-white/35 outline-none transition focus:border-cyan-300/35"
              aria-label="Search chat history"
            />
          </div>

          {recentChats.length === 0 ? (
            <div className="px-3 py-3 text-sm text-white/40">No chats yet</div>
          ) : filteredChats.length === 0 ? (
            <div className="px-3 py-3 text-sm text-white/40">No chats match your search.</div>
          ) : (
            <ul className="space-y-0.5">
              {filteredChats.map((chat, index) => (
                <li key={chat.id || `${chat.title}-${index}`} className="group relative">
                  <Link
                    href={chat.isStored ? `/recents/${chat.id}` : `/recents/${toChatSlug(chat.title)}`}
                    className={cn(
                      'block rounded-lg px-3 py-2 pr-10 text-sm text-white/72 transition hover:bg-white/[0.07] hover:text-white',
                      highlightedChatId === chat.id ? 'bg-cyan-400/12 text-white shadow-[0_0_0_1px_rgba(34,211,238,0.25)]' : '',
                    )}
                    title={chat.title}
                  >
                    <AnimatedChatTitle title={chat.title} className="block truncate" />
                  </Link>
                  <div className="absolute right-1 top-1/2 -translate-y-1/2">
                    <ChatActionsMenu
                      chatTitle={chat.title}
                      shareUrl={origin ? `${origin}${chat.isStored ? `/recents/${chat.id}` : `/recents/${toChatSlug(chat.title)}`}` : (chat.isStored ? `/recents/${chat.id}` : `/recents/${toChatSlug(chat.title)}`)}
                      projectOptions={projectOptions}
                      preferredSide="left"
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
        </div>

        <div className="mt-auto border-t border-white/10 px-3 py-3">
          {isLoggedIn ? (
            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.06]', collapsed ? 'justify-center px-0' : 'justify-between')}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                title={collapsed ? (profileName || 'User') : undefined}
              >
                {profileAvatarUrl ? (
                  <span className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,rgba(34,211,238,0.72),rgba(59,130,246,0.56),rgba(34,211,238,0.32))] p-[1.5px] shadow-[0_0_0_1px_rgba(34,211,238,0.2),0_4px_14px_rgba(14,116,144,0.3)]">
                    <Image src={profileAvatarUrl} alt="Profile" width={44} height={44} unoptimized className="h-full w-full rounded-full object-cover bg-[#0f141d]" />
                  </span>
                ) : (
                  <span className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,rgba(34,211,238,0.72),rgba(59,130,246,0.56),rgba(34,211,238,0.32))] p-[1.5px] shadow-[0_0_0_1px_rgba(34,211,238,0.2),0_4px_14px_rgba(14,116,144,0.3)]">
                    <div className="flex h-full w-full items-center justify-center rounded-full bg-white/80 text-2xl font-semibold text-black/80">
                      {(profileName || 'U').charAt(0).toUpperCase()}
                    </div>
                  </span>
                )}
                {!collapsed ? (
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[1.2rem] leading-none text-white/85">{profileName || 'User'}</p>
                    {profilePlan ? <p className="truncate text-xs text-white/45">{profilePlan}</p> : null}
                  </div>
                ) : null}
                {!collapsed ? <ChevronDown className={cn('h-4 w-4 text-white/55 transition', profileMenuOpen ? 'rotate-180' : '')} /> : null}
              </button>

              {profileMenuOpen ? (
                collapsed ? (
                  <div
                    role="menu"
                    className="absolute bottom-0 left-[calc(100%+0.5rem)] z-50 flex items-center gap-1 rounded-xl border border-white/10 bg-[#0b1120] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.55)]"
                  >
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                      aria-label="Profile"
                      title="Profile"
                    >
                      <UserRound className="h-4 w-4" />
                    </Link>
                    <Link
                      href="/settings"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                      aria-label="Settings"
                      title="Settings"
                    >
                      <Settings2 className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/80 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      aria-label="Logout"
                      title="Logout"
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div
                    role="menu"
                    className="absolute bottom-[calc(100%+0.5rem)] right-0 z-50 w-56 rounded-xl border border-white/10 bg-[#0b1120] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.55)]"
                  >
                    <p className="px-2 py-1 text-[11px] uppercase tracking-[0.14em] text-white/45">Account</p>
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                    >
                      <UserRound className="h-4 w-4" />
                      Profile
                    </Link>
                    <Link
                      href="/settings"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                    >
                      <Settings2 className="h-4 w-4" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-rose-200/85 transition hover:bg-rose-400/10 hover:text-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <LogOut className="h-4 w-4" />
                      {isLoggingOut ? 'Logging out...' : 'Logout'}
                    </button>
                  </div>
                )
              ) : null}
            </div>
          ) : (
            <div className={cn('w-full rounded-lg border border-white/10 bg-white/[0.02]', collapsed ? 'p-1.5' : 'p-2')}>
              {collapsed ? (
                <Link href="/login" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-white/75 transition hover:bg-white/10 hover:text-white" aria-label="Login or sign up" title="Login or sign up">
                  <LogIn className="h-4 w-4" />
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/75">
                    <User className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white/80">Login / Sign up</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Link href="/login" className="text-xs text-cyan-200 transition hover:text-cyan-100">Login</Link>
                      <span className="text-xs text-white/40">/</span>
                      <Link href="/register" className="text-xs text-cyan-200 transition hover:text-cyan-100">Sign up</Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      </aside>
    </>
  );
}
