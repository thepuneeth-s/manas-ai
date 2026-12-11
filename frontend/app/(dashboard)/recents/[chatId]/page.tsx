'use client';

import { ArrowLeft, ChevronDown, Loader2, Paperclip, SendHorizontal, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ComposerPlusMenu, type ResponseFeature, type StyleOption } from '@/components/chat/ComposerPlusMenu';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { InfinityGradientMark } from '@/components/shared/InfinityGradientMark';
import { VoiceWaveIcon } from '@/components/shared/VoiceWaveIcon';
import { useProjects } from '@/hooks/useProjects';
import { useVoice } from '@/hooks/useVoice';
import {
  buildChatMessages,
  conversationStorageKey,
  createConversationTitleFromMessages,
  findChatTitleBySlug,
  findConversationById,
  findConversationBySlug,
  formatConversationTime,
  loadRecentChatTitles,
  loadStoredConversations,
  recentSeedKey,
  recentStorageKey,
  upsertStoredConversation,
  type StoredConversationParticipants,
  type StoredChatConversation,
} from '@/lib/chatHistory';
import { loadRuntimeSettings } from '@/lib/runtimeSettings';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { checkOfflineOllamaPreflight } from '@/lib/offlineOllamaPreflight';
import { useUserStore } from '@/store/userStore';

const ModelSelector = dynamic(
  () => import('@/components/chat/ModelSelector').then((mod) => mod.ModelSelector),
  { ssr: false }
);

type ComposerAttachment = {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
  previewUrl?: string;
  textContent?: string;
  warning?: string;
};

const MAX_ATTACHMENT_TEXT_BYTES = 120_000;
const MAX_ATTACHMENT_TEXT_CHARS = 4_000;
const MAX_TOTAL_ATTACHMENT_CHARS = 8_000;

const STYLE_INSTRUCTIONS: Record<StyleOption, string> = {
  normal: '',
  learning: 'Teach step-by-step with short checks for understanding and one simple example.',
  concise: 'Be concise and focus on the key answer only.',
  explanatory: 'Explain clearly with reasoning, structure, and a brief example when helpful.',
  formal: 'Use a formal, professional tone.',
};

const FEATURE_INSTRUCTIONS: Record<ResponseFeature, string> = {
  'guided-learning': 'Act as a coach: ask 1-2 clarifying questions, then guide with numbered steps.',
  'deep-research': 'Be thorough: outline assumptions, provide structured reasoning, and list next steps. If uncertain, say so.',
};

const FILE_TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'csv', 'json', 'yaml', 'yml', 'log']);

export default function ChatConversationPage() {
  const params = useParams<{ chatId: string }>();
  const router = useRouter();
  const chatId = typeof params?.chatId === 'string' ? params.chatId : '';
  const userId = useUserStore((state) => state.userId);
  const { projectOptions, createProject } = useProjects();

  const [chatTitles, setChatTitles] = useState<string[]>([]);
  const [storedConversations, setStoredConversations] = useState<StoredChatConversation[]>([]);
  const [replyDraft, setReplyDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [isComposerVisible, setIsComposerVisible] = useState(true);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [responseFeature, setResponseFeature] = useState<ResponseFeature | null>(null);
  const [responseStyle, setResponseStyle] = useState<StyleOption>('normal');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [isVoiceMode, setIsVoiceMode] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const previousScrollTopRef = useRef(0);
  const shouldSnapToBottomRef = useRef(false);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastTypedDraftRef = useRef('');
  const {
    isListening,
    isSpeaking,
    supportsRecognition,
    startListening,
    stopListening,
  } = useVoice();

  const recentChatsStorageKey = useMemo(() => recentStorageKey(userId), [userId]);
  const recentChatsSeedKey = useMemo(() => recentSeedKey(userId), [userId]);
  const conversationsStorageKey = useMemo(() => conversationStorageKey(userId), [userId]);
  const starterProjects = projectOptions.slice(0, 6);
  const selectedProject = selectedProjectId
    ? projectOptions.find((project) => project.id === selectedProjectId) ?? null
    : null;
  const isVoiceActive = isVoiceMode || isListening || isSpeaking;
  const showListeningBadge = isListening;
  const showSpeakingBadge = isSpeaking;

  const buildConversationId = () => `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const buildMessageId = () => `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const buildProfileInitials = (value: string) => {
    const initials = value
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');

    return initials || 'U';
  };

  const buildTimedMessage = (role: 'user' | 'assistant', content: string) => {
    const createdAt = new Date().toISOString();
    return {
      id: buildMessageId(),
      role,
      content,
      createdAt,
      time: formatConversationTime(createdAt),
    };
  };

  const formatFileSize = (bytes: number) => {
    if (!bytes) {
      return '0 B';
    }

    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileExtension = (name: string) => {
    const parts = name.toLowerCase().split('.');
    return parts.length > 1 ? parts.pop() ?? '' : '';
  };

  const isReadableTextFile = (file: File) => {
    if (file.type.startsWith('text/')) {
      return true;
    }

    if (file.type === 'application/json') {
      return true;
    }

    const extension = getFileExtension(file.name);
    return FILE_TEXT_EXTENSIONS.has(extension);
  };

  const truncateText = (value: string, limit: number) => {
    if (value.length <= limit) {
      return value;
    }

    return `${value.slice(0, limit).trimEnd()}... [truncated]`;
  };

  const clearAttachments = () => {
    setAttachments((prev) => {
      for (const attachment of prev) {
        if (attachment.previewUrl) {
          URL.revokeObjectURL(attachment.previewUrl);
        }
      }
      return [];
    });
  };

  const handleAddFiles = () => {
    fileInputRef.current?.click();
  };

  const handleFilesSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';

    if (!selected.length) {
      return;
    }

    const processed = await Promise.all(
      selected.map(async (file) => {
        const attachment: ComposerAttachment = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          name: file.name,
          size: file.size,
          type: file.type,
        };

        if (file.type.startsWith('image/')) {
          attachment.previewUrl = URL.createObjectURL(file);
          return attachment;
        }

        if (isReadableTextFile(file)) {
          if (file.size > MAX_ATTACHMENT_TEXT_BYTES) {
            attachment.warning = 'File is too large to read here. Summarize or paste key parts.';
            return attachment;
          }

          try {
            const text = await file.text();
            attachment.textContent = truncateText(text.trim(), MAX_ATTACHMENT_TEXT_CHARS);
          } catch {
            attachment.warning = 'Unable to read this file. Please paste key parts.';
          }

          return attachment;
        }

        attachment.warning = 'File attached (content not parsed). Please paste key parts.';
        return attachment;
      })
    );

    setAttachments((prev) => [...prev, ...processed]);
  };

  const removeAttachment = (attachmentId: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === attachmentId);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== attachmentId);
    });
  };

  const buildAttachmentContext = (items: ComposerAttachment[]) => {
    if (!items.length) {
      return '';
    }

    let remaining = MAX_TOTAL_ATTACHMENT_CHARS;
    const blocks: string[] = ['Attached files (user provided):'];

    for (const attachment of items) {
      if (remaining <= 0) {
        blocks.push('Additional attachment text omitted for brevity.');
        break;
      }

      const header = `- ${attachment.name} (${formatFileSize(attachment.size)})`;

      if (attachment.textContent) {
        const slice = attachment.textContent.slice(0, remaining);
        remaining -= slice.length;
        const truncated = attachment.textContent.length > slice.length
          ? `${slice.trimEnd()}... [truncated]`
          : slice;
        blocks.push(`${header}\n${truncated}`);
        continue;
      }

      if (attachment.type.startsWith('image/')) {
        blocks.push(`${header}\nImage attached. Ask the user to describe it if needed.`);
        continue;
      }

      if (attachment.warning) {
        blocks.push(`${header}\n${attachment.warning}`);
        continue;
      }

      blocks.push(header);
    }

    return blocks.join('\n\n');
  };

  const buildComposerRequestMessage = (message: string) => {
    const instructions: string[] = [];
    const styleInstruction = STYLE_INSTRUCTIONS[responseStyle];
    if (styleInstruction) {
      instructions.push(`Style: ${responseStyle}. ${styleInstruction}`);
    }

    if (responseFeature) {
      instructions.push(`Mode: ${responseFeature.replace('-', ' ')}. ${FEATURE_INSTRUCTIONS[responseFeature]}`);
    }

    instructions.push(
      webSearchEnabled
        ? 'Web search: enabled. If you need up-to-date info, ask to use web search and do not fabricate sources.'
        : 'Web search: disabled. Do not claim to browse the web or access live data.'
    );

    if (selectedProject) {
      instructions.push(`Project context: ${selectedProject.title}. Prioritize this context.`);
    }

    const attachmentContext = buildAttachmentContext(attachments);

    if (instructions.length === 0 && !attachmentContext) {
      return message;
    }

    return [
      'Assistant instructions for this reply:',
      ...instructions.map((line) => `- ${line}`),
      attachmentContext ? `\n${attachmentContext}` : '',
      `\nUser message:\n${message}`,
    ].filter(Boolean).join('\n');
  };

  const scrollMessagesToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const container = messageListRef.current;
    if (!container) {
      return;
    }

    container.scrollTo({
      top: container.scrollHeight,
      behavior,
    });
    setIsNearBottom(true);
  };

  const handleMessagesScroll = () => {
    const container = messageListRef.current;
    if (!container) {
      return;
    }

    const currentScrollTop = container.scrollTop;
    const scrollDelta = currentScrollTop - previousScrollTopRef.current;

    if (isComposerFocused || replyDraft.trim().length > 0 || attachments.length > 0) {
      previousScrollTopRef.current = currentScrollTop;
      const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      setIsNearBottom(distanceFromBottom < 72);
      return;
    }

    if (messages.length > 0) {
      if (scrollDelta > 6) {
        setIsComposerVisible(true);
      } else if (scrollDelta < -6) {
        setIsComposerVisible(false);
      }
    }

    previousScrollTopRef.current = currentScrollTop;

    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    setIsNearBottom(distanceFromBottom < 72);
  };

  const compactHistoryText = (value: string, limit = 360) => {
    const compact = value.replace(/\s+/g, ' ').trim();
    if (!compact) {
      return '';
    }

    return compact.length > limit ? `${compact.slice(0, limit).trimEnd()}...` : compact;
  };

  const buildResumeRequestMessage = (history: StoredChatConversation['messages'], userMessage: string) => {
    const recentHistory = history.slice(-8)
      .map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${compactHistoryText(message.content)}`)
      .filter(Boolean);

    if (recentHistory.length === 0) {
      return userMessage;
    }

    return [
      'Continue the conversation. Recent context:',
      ...recentHistory,
      `User: ${userMessage}`,
    ].join('\n');
  };

  const toAssistantErrorMessage = (status: number, detail: string): string => {
    const normalized = detail.toLowerCase();

    if (
      status === 403
      && (
        normalized.includes('api key is service-blocked')
        || normalized.includes('api_key_service_blocked')
        || normalized.includes('generative language api')
        || normalized.includes('api access is denied')
      )
    ) {
      return 'Manas main Gemini key is blocked for the Generative Language API in this Google project. Please enable the API and remove restrictive API-key service limits, then retry.';
    }

    if (
      status === 400
      && (normalized.includes('gemini api key is required') || normalized.includes('google provider'))
    ) {
      return 'Google model requires your Gemini API key. Open Settings, paste your Gemini API key, save, and try again.';
    }

    if (
      status === 400
      && (normalized.includes('ollama cloud api key is required') || normalized.includes('ollama cloud provider'))
    ) {
      return 'Ollama Cloud model requires your API key. Open Settings, paste your API key, save, and try again.';
    }

    if (
      (status === 400 || status === 503)
      && (
        normalized.includes('local ollama')
        || normalized.includes('ollama is not reachable')
        || normalized.includes('model is not installed')
      )
    ) {
      return detail;
    }

    if (status === 401) {
      return 'Your session has expired. Please sign in again.';
    }

    if (status === 403) {
      return 'Your secure session needs to be refreshed. Please sign in again.';
    }

    if (status === 429 || normalized.includes('quota') || normalized.includes('rate-limit') || normalized.includes('rate limit')) {
      return 'Manas AI main Gemini key quota is exhausted for the current Google project. Please verify billing and quota in Google AI Studio for that project key.';
    }

    if (status === 503) {
      return 'The model service is temporarily unavailable. Please try again shortly.';
    }

    if (status >= 500 && detail) {
      return detail;
    }

    return 'I could not complete that request right now. Please try again.';
  };

  const handleCreateProjectFromMenu = () => {
    if (typeof window === 'undefined') {
      return;
    }

    const name = window.prompt('Project name');
    if (!name || !name.trim()) {
      return;
    }

    const created = createProject({ name: name.trim(), goal: '' });
    if (created) {
      router.push(`/projects/${created.id}`);
    }
  };

  const handleVoiceToggle = () => {
    if (!supportsRecognition || isSending) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }

    setVoiceError(null);

    if (isListening || isVoiceMode) {
      stopListening();
      setIsVoiceMode(false);
      setReplyDraft(lastTypedDraftRef.current);
      return;
    }

    setIsVoiceMode(true);
    lastTypedDraftRef.current = replyDraft;

    startListening({
      onInterim: (text) => {
        setReplyDraft(text);
      },
      onFinal: async (text) => {
        if (!text.trim()) {
          setReplyDraft(lastTypedDraftRef.current);
          setIsVoiceMode(false);
          return;
        }

        setReplyDraft('');
        await handleSendReply(text);
        setIsVoiceMode(false);
      },
      onError: (message) => {
        setVoiceError(`Voice input error: ${message}`);
        setReplyDraft(lastTypedDraftRef.current);
        setIsVoiceMode(false);
      },
    });
  };

  useEffect(() => {
    const hydrateRecents = () => {
      try {
        setChatTitles(loadRecentChatTitles(userId));
        setStoredConversations(loadStoredConversations(userId));
      } catch {
        setChatTitles([]);
        setStoredConversations([]);
      }
    };

    hydrateRecents();

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === recentChatsStorageKey || event.key === recentChatsSeedKey || event.key === conversationsStorageKey) {
        hydrateRecents();
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [conversationsStorageKey, recentChatsSeedKey, recentChatsStorageKey, userId]);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    return () => {
      for (const attachment of attachmentsRef.current) {
        if (attachment.previewUrl) {
          URL.revokeObjectURL(attachment.previewUrl);
        }
      }
    };
  }, []);


  const storedConversation = findConversationById(storedConversations, chatId)
    ?? findConversationBySlug(storedConversations, chatId);
  const conversationTitle = storedConversation?.title ?? findChatTitleBySlug(chatTitles, chatId);
  const fallbackUserName = userId?.split('@')[0] || 'You';
  const storedParticipants: StoredConversationParticipants = storedConversation?.participants ?? {
    user: {
      name: fallbackUserName,
      avatarKind: 'initials',
      initials: fallbackUserName.slice(0, 2).toUpperCase(),
    },
    assistant: {
      name: 'Manas AI',
      avatarKind: 'logo',
      avatarUrl: '/brand/manas-ai-logo.png',
      initials: 'M',
    },
  };

  const userProfileName = storedParticipants.user.name || fallbackUserName;
  const userProfileInitials = storedParticipants.user.initials || buildProfileInitials(userProfileName);

  const messageCount = storedConversation?.messages.length ?? 0;
  const messages = conversationTitle
    ? storedConversation
      ? storedConversation.messages.map((message) => ({
          ...message,
          time: message.time ?? formatConversationTime(message.createdAt),
        }))
      : buildChatMessages(conversationTitle)
    : [];
  const hasReplyText = replyDraft.trim().length > 0;
  const hasConversation = messages.length > 0;

  useEffect(() => {
    if (!hasConversation) {
      setIsComposerVisible(true);
      previousScrollTopRef.current = 0;
      return;
    }

    previousScrollTopRef.current = messageListRef.current?.scrollTop ?? 0;
  }, [hasConversation]);

  useEffect(() => {
    if (!conversationTitle) {
      return;
    }

    const shouldAutoScroll = shouldSnapToBottomRef.current || isNearBottom || isSending;
    if (!shouldAutoScroll) {
      return;
    }

    window.requestAnimationFrame(() => {
      scrollMessagesToBottom(shouldSnapToBottomRef.current ? 'auto' : 'smooth');
      shouldSnapToBottomRef.current = false;
    });
  }, [conversationTitle, isNearBottom, isSending, messageCount]);

  if (!conversationTitle) {
    return (
      <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
        <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
          <ChatSidebar activeSection="chats" />
          <main className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8 lg:px-12">
            <div className="rounded-2xl border border-white/10 bg-[#0e1118]/95 px-6 py-5 text-center">
              <p className="text-lg font-semibold">Conversation not found</p>
              <Link href="/recents" className="mt-3 inline-flex items-center gap-2 text-sm text-cyan-200 hover:text-cyan-100">
                <ArrowLeft className="h-4 w-4" />
                Back to chat history
              </Link>
            </div>
          </main>
        </div>
      </div>
    );
  }

  const handleSendReply = async (overrideMessage?: string) => {
    const rawMessage = (overrideMessage ?? replyDraft).trim();
    if (!rawMessage || isSending || !conversationTitle) {
      return;
    }

    const requestMessage = buildComposerRequestMessage(rawMessage);
    setReplyDraft('');
    setIsSending(true);
    shouldSnapToBottomRef.current = true;

    const runtimeSettings = loadRuntimeSettings(userId ?? null);
    const selectedProviderId = runtimeSettings.mode === 'offline' ? 'offline-ollama' : runtimeSettings.onlineProvider;
    const selectedModelId = runtimeSettings.mode === 'offline'
      ? runtimeSettings.offlineOllamaModel
      : runtimeSettings.onlineProvider === 'gemini'
        ? runtimeSettings.onlineGeminiModel
        : runtimeSettings.onlineProvider === 'manas-ai'
          ? runtimeSettings.onlineManasModel
          : runtimeSettings.onlineOllamaModel;

    if (selectedProviderId === 'gemini' && !runtimeSettings.geminiApiKey.trim()) {
      const assistantMessage = buildTimedMessage('assistant', 'Google model requires your Gemini API key. Open Settings, paste your Gemini API key, save, and try again.');
      const now = new Date().toISOString();
      const conversationId = storedConversation?.id ?? buildConversationId();
      const createdAt = storedConversation?.createdAt ?? now;
      const nextMessages = [...(storedConversation?.messages ?? []), buildTimedMessage('user', rawMessage), assistantMessage];
      const nextTitle = conversationTitle || createConversationTitleFromMessages(nextMessages);
      const nextConversation: StoredChatConversation = {
        id: conversationId,
        title: nextTitle,
        createdAt,
        updatedAt: now,
        participants: storedConversation?.participants ?? storedParticipants,
        messages: nextMessages,
      };
      const nextStored = upsertStoredConversation(userId, nextConversation);
      setStoredConversations(nextStored);
      setChatTitles(loadRecentChatTitles(userId));
      if (chatId !== conversationId) {
        router.replace(`/recents/${conversationId}`);
      }
      setIsSending(false);
      return;
    }

    if (selectedProviderId === 'ollama-cloud' && !runtimeSettings.ollamaCloudApiKey.trim()) {
      const assistantMessage = buildTimedMessage('assistant', 'Ollama Cloud model requires your API key. Open Settings, paste your API key, save, and try again.');
      const now = new Date().toISOString();
      const conversationId = storedConversation?.id ?? buildConversationId();
      const createdAt = storedConversation?.createdAt ?? now;
      const nextMessages = [...(storedConversation?.messages ?? []), buildTimedMessage('user', rawMessage), assistantMessage];
      const nextTitle = conversationTitle || createConversationTitleFromMessages(nextMessages);
      const nextConversation: StoredChatConversation = {
        id: conversationId,
        title: nextTitle,
        createdAt,
        updatedAt: now,
        participants: storedConversation?.participants ?? storedParticipants,
        messages: nextMessages,
      };
      const nextStored = upsertStoredConversation(userId, nextConversation);
      setStoredConversations(nextStored);
      setChatTitles(loadRecentChatTitles(userId));
      if (chatId !== conversationId) {
        router.replace(`/recents/${conversationId}`);
      }
      setIsSending(false);
      return;
    }

    if (selectedProviderId === 'offline-ollama') {
      const preflight = await checkOfflineOllamaPreflight(selectedModelId);
      if (!preflight.ok) {
        const assistantMessage = buildTimedMessage('assistant', preflight.detail);
        const now = new Date().toISOString();
        const conversationId = storedConversation?.id ?? buildConversationId();
        const createdAt = storedConversation?.createdAt ?? now;
        const nextMessages = [...(storedConversation?.messages ?? []), buildTimedMessage('user', rawMessage), assistantMessage];
        const nextTitle = conversationTitle || createConversationTitleFromMessages(nextMessages);
        const nextConversation: StoredChatConversation = {
          id: conversationId,
          title: nextTitle,
          createdAt,
          updatedAt: now,
          participants: storedConversation?.participants ?? storedParticipants,
          messages: nextMessages,
        };
        const nextStored = upsertStoredConversation(userId, nextConversation);
        setStoredConversations(nextStored);
        setChatTitles(loadRecentChatTitles(userId));
        if (chatId !== conversationId) {
          router.replace(`/recents/${conversationId}`);
        }
        setIsSending(false);
        return;
      }
    }

    const sessionResult = supabase ? await supabase.auth.getSession() : null;
    const accessToken = sessionResult?.data.session?.access_token ?? '';
    if (!accessToken) {
      router.push('/login');
      setIsSending(false);
      return;
    }

    const now = new Date().toISOString();
    const conversationId = storedConversation?.id ?? buildConversationId();
    const createdAt = storedConversation?.createdAt ?? now;
    const existingMessages = storedConversation?.messages ?? [];
    const userMessage = buildTimedMessage('user', rawMessage);
    const nextMessages = [...existingMessages, userMessage];
    const nextTitle = conversationTitle || createConversationTitleFromMessages(nextMessages);
    const nextConversation: StoredChatConversation = {
      id: conversationId,
      title: nextTitle,
      createdAt,
      updatedAt: now,
      participants: storedConversation?.participants ?? storedParticipants,
      messages: nextMessages,
    };

    const nextStored = upsertStoredConversation(userId, nextConversation);
    setStoredConversations(nextStored);
    setChatTitles(loadRecentChatTitles(userId));
    if (chatId !== conversationId) {
      router.replace(`/recents/${conversationId}`);
    }

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: buildResumeRequestMessage(existingMessages, requestMessage),
          user_message: rawMessage,
          provider: selectedProviderId,
          model: selectedModelId,
          gemini_api_key: selectedProviderId === 'gemini' ? runtimeSettings.geminiApiKey.trim() : undefined,
          ollama_cloud_api_key: selectedProviderId === 'ollama-cloud' ? runtimeSettings.ollamaCloudApiKey.trim() : undefined,
          web_search: webSearchEnabled,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        router.push('/login');
        return;
      }

      const payload = await response.json().catch(() => ({} as { reply?: string; detail?: string }));

      if (!response.ok) {
        const failureMessage = payload?.detail ?? 'Unable to get a response right now.';
        const assistantMessage = buildTimedMessage('assistant', toAssistantErrorMessage(response.status, failureMessage));
        const updatedConversation: StoredChatConversation = {
          ...nextConversation,
          updatedAt: new Date().toISOString(),
          messages: [...nextMessages, assistantMessage],
        };
        const updatedStored = upsertStoredConversation(userId, updatedConversation);
        setStoredConversations(updatedStored);
        setChatTitles(loadRecentChatTitles(userId));
        return;
      }

      const assistantReply = typeof payload?.reply === 'string' ? payload.reply.trim() : '';
      const assistantMessage = buildTimedMessage(
        'assistant',
        assistantReply.length > 0 ? assistantReply : 'I could not generate a response this time. Please try again.',
      );
      const updatedConversation: StoredChatConversation = {
        ...nextConversation,
        updatedAt: new Date().toISOString(),
        messages: [...nextMessages, assistantMessage],
      };
      const updatedStored = upsertStoredConversation(userId, updatedConversation);
      setStoredConversations(updatedStored);
      setChatTitles(loadRecentChatTitles(userId));
      clearAttachments();
    } catch {
      const assistantMessage = buildTimedMessage('assistant', toAssistantErrorMessage(502, 'Network error while contacting Manas AI. Please try again.'));
      const updatedConversation: StoredChatConversation = {
        ...nextConversation,
        updatedAt: new Date().toISOString(),
        messages: [...nextMessages, assistantMessage],
      };
      const updatedStored = upsertStoredConversation(userId, updatedConversation);
      setStoredConversations(updatedStored);
      setChatTitles(loadRecentChatTitles(userId));
    } finally {
      setIsSending(false);
    }
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }

    router.push('/recents');
  };

  return (
    <div className="h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex h-screen w-full max-w-[1440px]">
          <ChatSidebar activeSection="chats" mobileToggleOffset="below-chat-header" />

          <main className="flex min-h-0 flex-1 overflow-hidden px-4 pb-6 pt-6 sm:px-8 sm:py-6 lg:px-12">
          <section className="relative mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-4 overflow-hidden">
            <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#060607] pb-3">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 text-white/65 transition hover:bg-white/[0.08] hover:text-white"
                  aria-label="Go back to chat history"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <div className="flex min-w-0 items-center gap-2 overflow-hidden text-sm text-white/55">
                  <Link href="/recents" className="transition hover:text-white/85">Chats</Link>
                  <span>/</span>
                  <span className="truncate text-white/75">{conversationTitle}</span>
                </div>
              </div>

              <h1 className="min-w-0 flex-1 truncate text-right text-base font-semibold text-white sm:text-lg">
                {conversationTitle}
              </h1>
            </header>

            <div
              ref={messageListRef}
              onScroll={handleMessagesScroll}
              className="flex-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain p-1 sm:p-2"
            >
              {messages.map((message) => {
                const isUserMessage = message.role === 'user';
                const participant = isUserMessage ? storedParticipants.user : storedParticipants.assistant;

                return (
                  <div key={message.id} className={[
                    'flex w-full items-start gap-2.5',
                    isUserMessage ? 'justify-end' : 'justify-start',
                  ].join(' ')}>
                    {!isUserMessage ? (
                      <div className="relative mt-1 h-8 w-8 shrink-0 overflow-hidden rounded-full border border-cyan-300/35 bg-[#11151d] shadow-[0_0_14px_rgba(6,182,212,0.2)]">
                        <Image
                          src={participant.avatarUrl || '/brand/manas-ai-logo.png'}
                          alt={participant.name}
                          fill
                          sizes="32px"
                          className="object-cover"
                        />
                      </div>
                    ) : null}

                    <div className={cn('max-w-[82%]', isUserMessage ? 'items-end' : 'items-start')}>
                      <div
                        className={cn(
                          'rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-[0_6px_20px_rgba(0,0,0,0.22)]',
                          isUserMessage
                            ? 'border border-cyan-300/35 bg-cyan-400/14 text-cyan-50'
                            : 'border border-white/12 bg-white/[0.06] text-white/88'
                        )}
                      >
                        {isUserMessage ? (
                          <p className="whitespace-pre-wrap">{message.content}</p>
                        ) : (
                          <div className="max-w-none text-white/88">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={{
                                p: ({ children }) => <p className="mb-2 whitespace-pre-wrap last:mb-0">{children}</p>,
                                ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
                                ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
                                li: ({ children }) => <li>{children}</li>,
                                a: ({ children, href }) => (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="break-all text-cyan-200 underline decoration-cyan-300/60 underline-offset-2 hover:text-cyan-100"
                                  >
                                    {children}
                                  </a>
                                ),
                                table: ({ children }) => (
                                  <div className="my-2 overflow-x-auto rounded-lg border border-white/10">
                                    <table className="min-w-full border-collapse text-left text-xs sm:text-sm">{children}</table>
                                  </div>
                                ),
                                thead: ({ children }) => <thead className="bg-white/10">{children}</thead>,
                                th: ({ children }) => <th className="border-b border-white/10 px-3 py-2 font-semibold text-white">{children}</th>,
                                td: ({ children }) => <td className="border-b border-white/10 px-3 py-2 align-top">{children}</td>,
                                code: ({ children, className, ...props }: React.ComponentPropsWithoutRef<'code'>) => {
                                  const isBlock = typeof className === 'string' && className.includes('language-');

                                  if (isBlock) {
                                    return (
                                      <code className="block overflow-x-auto rounded-md bg-black/35 px-3 py-2 text-xs text-cyan-100" {...props}>
                                        {children}
                                      </code>
                                    );
                                  }

                                  return (
                                    <code className="rounded bg-black/35 px-1.5 py-0.5 text-[0.85em] text-cyan-100" {...props}>
                                      {children}
                                    </code>
                                  );
                                },
                              }}
                            >
                              {message.content}
                            </ReactMarkdown>
                          </div>
                        )}
                      </div>
                    </div>

                    {isUserMessage ? (
                      <div
                        title={userProfileName}
                        aria-label={`User profile: ${userProfileName}`}
                        className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-cyan-200/40 bg-gradient-to-br from-cyan-400/35 via-blue-400/30 to-cyan-600/40 text-[11px] font-semibold uppercase tracking-wide text-cyan-50 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                      >
                        {userProfileInitials}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {isSending ? (
                <div className="flex w-full items-start justify-start gap-2.5">
                  <div className="relative mt-1 h-8 w-8 shrink-0 overflow-hidden rounded-full border border-cyan-300/35 bg-[#11151d] shadow-[0_0_14px_rgba(6,182,212,0.2)]">
                    <Image
                      src="/brand/manas-ai-logo.png"
                      alt="Manas AI"
                      fill
                      sizes="32px"
                      className="object-cover"
                    />
                  </div>

                  <div className="inline-flex items-center gap-2 rounded-2xl border border-cyan-300/20 bg-cyan-500/[0.08] px-4 py-3 text-sm text-white/85">
                    <InfinityGradientMark className="h-4 w-9 drop-shadow-[0_0_10px_rgba(56,189,248,0.35)]" />
                    <span className="animate-pulse">Manas is thinking...</span>
                  </div>
                </div>
              ) : null}
            </div>

            {messageCount > 0 && !isNearBottom ? (
              <div className={cn(
                'pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4 transition-all duration-200',
                isComposerVisible ? 'bottom-[5.4rem]' : 'bottom-4',
              )}>
                <button
                  type="button"
                  onClick={() => scrollMessagesToBottom('smooth')}
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-cyan-300/35 bg-[#0f141d]/95 px-3 py-1.5 text-xs font-semibold text-cyan-100 shadow-[0_6px_22px_rgba(0,0,0,0.38)] transition hover:bg-[#131b26]"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  Jump to latest
                </button>
              </div>
            ) : null}

            <div
              className={cn(
                'rounded-[20px] border border-white/10 bg-[#121419]/90 shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.35),0_0_0_0.5px_rgba(255,255,255,0.08)] transition-all duration-200 hover:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.4),0_0_0_0.5px_rgba(255,255,255,0.16)] focus-within:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.5),0_0_0_0.5px_rgba(255,255,255,0.2)]',
                hasConversation
                  ? cn(
                      'relative z-20',
                      isComposerVisible
                        ? 'mt-2 max-h-[13rem] translate-y-0 overflow-visible border-white/10 opacity-100'
                        : 'pointer-events-none mt-0 max-h-0 translate-y-2 overflow-hidden border-transparent opacity-0'
                    )
                  : 'relative z-10 mt-8 overflow-visible'
              )}
            >
              <div className={cn('flex flex-col', hasConversation ? 'm-2.5 gap-2' : 'm-3.5 gap-3')}>
                <div className="relative">
                  <textarea
                    aria-label="Reply in chat"
                    value={replyDraft}
                    onChange={(event) => setReplyDraft(event.target.value)}
                    onFocus={() => {
                      setIsComposerVisible(true);
                      setIsComposerFocused(true);
                      if (isVoiceMode || isListening) {
                        stopListening();
                        setIsVoiceMode(false);
                        setVoiceError(null);
                      }
                    }}
                    onBlur={() => setIsComposerFocused(false)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        handleSendReply();
                      }
                    }}
                    placeholder="Reply..."
                    className="w-full resize-none bg-transparent pl-[6px] pt-[6px] text-base text-white/90 placeholder:text-white/35 outline-none min-h-[3rem] max-h-96"
                    rows={2}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handleFilesSelected}
                    accept="image/*,.txt,.md,.markdown,.csv,.json,.yaml,.yml,.log"
                    className="hidden"
                  />
                </div>

                <div className="relative flex w-full items-center gap-2">
                  <div className="relative flex min-w-0 flex-1 items-center gap-1">
                    <ComposerPlusMenu
                      projects={starterProjects}
                      webSearchEnabled={webSearchEnabled}
                      responseFeature={responseFeature}
                      style={responseStyle}
                      selectedProjectId={selectedProjectId}
                      onAddFiles={handleAddFiles}
                      onToggleWebSearch={setWebSearchEnabled}
                      onResponseFeatureChange={setResponseFeature}
                      onStyleChange={setResponseStyle}
                      onSelectProject={setSelectedProjectId}
                      onCreateProject={handleCreateProjectFromMenu}
                    />
                  </div>

                  <ModelSelector />

                  {hasReplyText || isSending ? (
                    <button
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 text-cyan-100 transition hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                      aria-label="Send message"
                      type="button"
                      onClick={() => handleSendReply()}
                      disabled={!hasReplyText || isSending}
                    >
                      {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                    </button>
                  ) : (
                    <button
                      className={cn(
                        'voice-btn inline-flex h-8 items-center justify-center rounded-lg px-1.5 text-white/75 transition hover:bg-white/10 hover:text-white',
                        isVoiceActive ? 'is-voice-active border border-cyan-300/40 bg-cyan-400/15 text-cyan-100' : '',
                        isListening ? 'is-voice-listening' : '',
                        isSpeaking ? 'is-voice-speaking' : '',
                      )}
                      aria-label={isVoiceActive ? (isListening ? 'Listening for voice input' : 'Voice mode active') : 'Use voice input'}
                      aria-pressed={isVoiceActive}
                      type="button"
                      onClick={handleVoiceToggle}
                      disabled={isSending}
                    >
                      <VoiceWaveIcon />
                    </button>
                  )}
                </div>

                {attachments.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-2">
                    {attachments.map((attachment) => (
                      <div key={attachment.id} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1">
                        {attachment.previewUrl ? (
                          <Image
                            src={attachment.previewUrl}
                            alt={attachment.name}
                            width={32}
                            height={32}
                            unoptimized
                            className="h-8 w-8 rounded-md object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/[0.08]">
                            <Paperclip className="h-4 w-4 text-white/70" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="max-w-[10rem] truncate text-[11px] font-semibold text-white/85">{attachment.name}</p>
                          <p className="text-[10px] text-white/50">{formatFileSize(attachment.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAttachment(attachment.id)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-white/55 transition hover:bg-white/10 hover:text-white"
                          aria-label={`Remove ${attachment.name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}

                {selectedProject || responseFeature || responseStyle !== 'normal' || !webSearchEnabled ? (
                  <div className="mt-1 flex flex-wrap justify-end gap-2">
                    {selectedProject ? (
                      <span className="rounded-full border border-cyan-300/35 bg-cyan-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-100/85">
                        Project: {selectedProject.title}
                      </span>
                    ) : null}
                    {responseFeature ? (
                      <span className="rounded-full border border-blue-300/35 bg-blue-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-100/85">
                        {responseFeature.replace('-', ' ')}
                      </span>
                    ) : null}
                    {responseStyle !== 'normal' ? (
                      <span className="rounded-full border border-violet-300/35 bg-violet-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-100/85">
                        Style: {responseStyle}
                      </span>
                    ) : null}
                    {!webSearchEnabled ? (
                      <span className="rounded-full border border-amber-300/35 bg-amber-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-100/85">
                        Web search off
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {showListeningBadge || showSpeakingBadge ? (
                  <div className="mt-1 flex justify-end gap-2">
                    {showListeningBadge ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/40 bg-cyan-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-100/90">
                        <span className="h-1.5 w-1.5 rounded-full bg-cyan-200 animate-pulse" aria-hidden="true" />
                        Listening...
                      </span>
                    ) : null}
                    {showSpeakingBadge ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-amber-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100/90">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-200 animate-pulse" aria-hidden="true" />
                        Speaking...
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {voiceError ? (
                  <p className="text-xs text-amber-200/90">{voiceError}</p>
                ) : null}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
