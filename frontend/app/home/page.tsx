'use client';

import { ArrowLeft, Check, ChevronDown, Loader2, Paperclip, RotateCcw, SendHorizontal, Share2, ThumbsDown, ThumbsUp, Volume2, VolumeX, X, HelpCircle } from 'lucide-react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { useUserStore } from '@/store/userStore';
import MobiusLoop from '@/components/animations/MobiusLoop';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { VoiceWaveIcon } from '@/components/shared/VoiceWaveIcon';
import { ComposerPlusMenu, type ResponseFeature, type StyleOption } from '@/components/chat/ComposerPlusMenu';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { InfinityGradientMark } from '@/components/shared/InfinityGradientMark';
import { useProjects } from '@/hooks/useProjects';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import { useVoice } from '@/hooks/useVoice';
import {
  DEFAULT_RUNTIME_SETTINGS,
  GEMINI_MODEL_OPTIONS,
  MANAS_AI_MODEL_OPTIONS,
  OFFLINE_OLLAMA_MODEL_OPTIONS,
  OLLAMA_CLOUD_MODEL_OPTIONS,
  type RuntimeSettings,
  loadRuntimeSettings,
  runtimeSettingsStorageKey,
} from '@/lib/runtimeSettings';
import { supabase } from '@/lib/supabase';
import type { ChatMessage as ConversationMessage } from '@/types/chat.types';
import { cn } from '@/lib/utils';
import {
  createConversationTitleFromMessages,
  formatConversationTime,
  type StoredConversationParticipants,
  upsertStoredConversation as upsertChatConversation,
} from '@/lib/chatHistory';
import { autoCreateReminderFromConversation } from '@/lib/autoReminderFromConversation';
import { checkOfflineOllamaPreflight } from '@/lib/offlineOllamaPreflight';

const ModelSelector = dynamic(
  () => import('@/components/chat/ModelSelector').then((mod) => mod.ModelSelector),
  { ssr: false }
);

const SETTINGS_SAVED_NOTICE_KEY = 'manas:settings-saved-notice';

const geminiModelMetaById = new Map(
  GEMINI_MODEL_OPTIONS.map((option) => [option.id, option]),
);

const manasModelMetaById = new Map(
  MANAS_AI_MODEL_OPTIONS.map((option) => [option.id, option]),
);

const ollamaCloudModelMetaById = new Map(
  OLLAMA_CLOUD_MODEL_OPTIONS.map((option) => [option.id, option]),
);

const offlineOllamaModelMetaById = new Map(
  OFFLINE_OLLAMA_MODEL_OPTIONS.map((option) => [option.id, option]),
);

type NoticeType = 'settings' | 'model';
type AssistantReaction = 'like' | 'dislike';
type ChatMessageWithMeta = ConversationMessage & { createdAt?: string; time?: string };

type SendPromptOptions = {
  appendUserMessage?: boolean;
  speakReply?: boolean;
  autoListenAfterSpeak?: boolean;
  requestMessage?: string;
};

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

const buildProfileInitials = (value: string) => {
  const initials = value
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  return initials || 'U';
};

const WAKE_WORDS = [
  'manas',
  'hey manas',
  'hi manas',
  'ok manas',
  'okay manas',
  'yo manas',
  'hello manas',
];

const STOP_COMMANDS = [
  'stop',
  'pause',
  'wait',
  'hold up',
  'hold on',
  'one moment',
  'wait a second',
  'cancel',
  'be quiet',
  'stop talking',
  'silence',
  'mute',
  'quiet',
  'enough',
];

const TOPIC_COMMANDS = [
  'next',
  'skip',
  'next topic',
  'new topic',
  'switch topic',
  'change topic',
  'different subject',
  'different topic',
  'start over',
  'go back',
  'repeat',
  'listen',
];

const normalizeVoiceText = (value: string) => value
  .toLowerCase()
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const matchesCommand = (normalized: string, command: string) => {
  if (!normalized || !command) {
    return false;
  }

  const pattern = new RegExp(`\\b${escapeRegExp(command)}\\b`);
  return pattern.test(normalized);
};

const stripWakeWord = (value: string) => {
  const trimmed = value.trim();
  for (const phrase of WAKE_WORDS) {
    const pattern = new RegExp(`^${escapeRegExp(phrase)}\\b[\\s,.:;!?-]*`, 'i');
    if (pattern.test(trimmed)) {
      return {
        hasWakeWord: true,
        text: trimmed.replace(pattern, '').trim(),
      };
    }
  }

  return { hasWakeWord: false, text: value };
};

const isBargeInCommand = (value: string) => {
  const normalized = normalizeVoiceText(value);
  if (!normalized) {
    return false;
  }

  const commands = [...STOP_COMMANDS, ...TOPIC_COMMANDS];

  return commands.some((command) => matchesCommand(normalized, command));
};

const isStopCommand = (value: string) => {
  const normalized = normalizeVoiceText(value);
  if (!normalized) {
    return false;
  }

  return STOP_COMMANDS.some((command) => matchesCommand(normalized, command));
};

const isEchoOfAssistant = (value: string, spokenText: string) => {
  const normalized = normalizeVoiceText(value);
  const spoken = normalizeVoiceText(spokenText);

  if (!normalized || !spoken) {
    return false;
  }

  if (normalized.length < 12) {
    return false;
  }

  return spoken.includes(normalized);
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

const getBargeInAction = (rawText: string, spokenText: string) => {
  const normalized = normalizeVoiceText(rawText);
  if (!normalized) {
    return { kind: 'ignore' as const, text: '' };
  }

  if (isEchoOfAssistant(normalized, spokenText)) {
    return { kind: 'ignore' as const, text: '' };
  }

  const stripped = stripWakeWord(rawText);
  const normalizedStripped = normalizeVoiceText(stripped.text);
  const isCommand = isBargeInCommand(normalizedStripped) || isBargeInCommand(normalized);

  if (isCommand) {
    return { kind: 'command' as const, text: '' };
  }

  if (!stripped.hasWakeWord) {
    return { kind: 'ignore' as const, text: '' };
  }

  const words = normalizedStripped.split(' ').filter(Boolean);
  if (words.length < 1) {
    return { kind: 'ignore' as const, text: '' };
  }

  return { kind: 'prompt' as const, text: stripped.text };
};

export default function HomeScreen() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const userId = useUserStore((state) => state.userId);
  const greetingName = userId?.split('@')[0];
  const [promptDraft, setPromptDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessageWithMeta[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeChatTitle, setActiveChatTitle] = useState<string | null>(null);
  const [activeChatCreatedAt, setActiveChatCreatedAt] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const { isIncognito, isHydrated: isIncognitoHydrated, toggleIncognito } = useIncognitoMode();
  const [activeNotice, setActiveNotice] = useState<NoticeType | null>(null);
  const [noticeQueue, setNoticeQueue] = useState<NoticeType[]>([]);
  const [noticeAnimationToken, setNoticeAnimationToken] = useState(0);
  const [hasHydratedSettings, setHasHydratedSettings] = useState(false);
  const [pendingSettingsSavedNotice, setPendingSettingsSavedNotice] = useState(false);
  const [runtimeSettings, setRuntimeSettings] = useState<RuntimeSettings>(DEFAULT_RUNTIME_SETTINGS);
  const [assistantReactions, setAssistantReactions] = useState<Record<string, AssistantReaction>>({});
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isVoiceMode, setIsVoiceMode] = useState(false);
  const isLightTheme = (resolvedTheme ?? 'dark') === 'light';
  const { projectOptions, createProject } = useProjects();
  const previousModelNoticeKeyRef = useRef<string | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const copiedResetTimeoutRef = useRef<number | null>(null);
  const previousScrollTopRef = useRef(0);
  const shouldSnapToBottomRef = useRef(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [isComposerVisible, setIsComposerVisible] = useState(true);
  const lastTypedDraftRef = useRef('');
  const currentSpokenTextRef = useRef('');
  const lastBargeInAtRef = useRef(0);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [responseFeature, setResponseFeature] = useState<ResponseFeature | null>(null);
  const [responseStyle, setResponseStyle] = useState<StyleOption>('normal');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const {
    isListening,
    isSpeaking,
    supportsRecognition,
    supportsSpeech,
    startListening,
    stopListening,
    speak,
    cancelSpeak,
  } = useVoice();
  const isVoiceActive = isVoiceMode || isListening || isSpeaking;
  const showListeningBadge = isListening;
  const showSpeakingBadge = isSpeaking;
  const starterProjects = projectOptions.slice(0, 6);
  const selectedProject = selectedProjectId
    ? projectOptions.find((project) => project.id === selectedProjectId) ?? null
    : null;

  const hasPromptText = promptDraft.trim().length > 0;
  const hasConversation = messages.length > 0;
  const userProfileName = greetingName || 'You';
  const userProfileInitials = buildProfileInitials(userProfileName);
  const displayedConversationTitle = activeChatTitle ?? (hasConversation ? createConversationTitleFromMessages(messages) : null);

  const buildMessageId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const buildConversationId = () => `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const buildTimedMessage = (role: ConversationMessage['role'], content: string): ChatMessageWithMeta => {
    const createdAt = new Date().toISOString();
    return {
      id: buildMessageId(),
      role,
      content,
      createdAt,
      time: formatConversationTime(createdAt),
    };
  };

  const buildConversationParticipants = (): StoredConversationParticipants => {
    const fallbackUserName = userProfileName || 'You';

    let profileName = fallbackUserName;
    let profileAvatarUrl = '';

    if (typeof window !== 'undefined') {
      try {
        const profileStorageKey = `manas:profile:${userId ?? 'guest'}`;
        const rawProfile = window.localStorage.getItem(profileStorageKey);
        if (rawProfile) {
          const parsed = JSON.parse(rawProfile) as { name?: string; avatarUrl?: string };
          if (typeof parsed.name === 'string' && parsed.name.trim()) {
            profileName = parsed.name.trim();
          }

          if (typeof parsed.avatarUrl === 'string' && parsed.avatarUrl.trim()) {
            profileAvatarUrl = parsed.avatarUrl.trim();
          }
        }
      } catch {
        // Keep fallback profile values if local profile data is not available.
      }
    }

    return {
      user: {
        name: profileName,
        avatarKind: profileAvatarUrl ? 'image' : 'initials',
        avatarUrl: profileAvatarUrl || undefined,
        initials: buildProfileInitials(profileName),
      },
      assistant: {
        name: 'Manas AI',
        avatarKind: 'logo',
        avatarUrl: '/brand/manas-ai-logo.png',
        initials: 'M',
      },
    };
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

  const buildAttachmentContext = useCallback((items: ComposerAttachment[]) => {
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
  }, []);

  const buildComposerRequestMessage = useCallback((message: string) => {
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
  }, [attachments, buildAttachmentContext, responseFeature, responseStyle, selectedProject, webSearchEnabled]);


  const persistConversationSnapshot = (
    conversationId: string | null,
    conversationTitle: string | null,
    conversationCreatedAt: string | null,
    nextMessages: ChatMessageWithMeta[],
  ) => {
    if (!isIncognitoHydrated || isIncognito || !conversationId || !conversationTitle || nextMessages.length === 0) {
      return;
    }

    const now = new Date().toISOString();

    upsertChatConversation(userId, {
      id: conversationId,
      title: conversationTitle,
      createdAt: conversationCreatedAt ?? now,
      updatedAt: now,
      participants: buildConversationParticipants(),
      messages: nextMessages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        time: message.time,
      })),
    });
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

    if (hasConversation) {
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

  const handleNewChat = () => {
    setMessages([]);
    setPromptDraft('');
    setActiveChatId(null);
    setActiveChatTitle(null);
    setActiveChatCreatedAt(null);
    setIsSending(false);
    setIsNearBottom(true);
    setIsComposerVisible(true);
    setAssistantReactions({});
    setSpeakingMessageId(null);
    setIsVoiceMode(false);
    previousScrollTopRef.current = 0;
    currentSpokenTextRef.current = '';
    clearAttachments();
    setSelectedProjectId(null);
    cancelSpeak();
    stopListening();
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
      setSelectedProjectId(created.id);
      router.push(`/projects/${created.id}`);
    }
  };

  const summarizeFeedbackSnippet = (text: string) => {
    const compact = text.replace(/\s+/g, ' ').trim();
    if (compact.length <= 180) {
      return compact;
    }

    return `${compact.slice(0, 180).trimEnd()}...`;
  };

  const buildAssistantFeedbackHints = () => {
    const hints: string[] = [];

    for (let index = messages.length - 1; index >= 0 && hints.length < 6; index -= 1) {
      const message = messages[index];
      if (message.role !== 'assistant') {
        continue;
      }

      const reaction = assistantReactions[message.id];
      if (!reaction) {
        continue;
      }

      const snippet = summarizeFeedbackSnippet(message.content);
      hints.push(
        reaction === 'like'
          ? `User liked this assistant response style/content: ${snippet}`
          : `User disliked this assistant response style/content: ${snippet}`
      );
    }

    return hints.reverse();
  };

  const setAssistantReaction = (messageId: string, reaction: AssistantReaction) => {
    setAssistantReactions((previous) => {
      const current = previous[messageId];
      if (current === reaction) {
        const next = { ...previous };
        delete next[messageId];
        return next;
      }

      return {
        ...previous,
        [messageId]: reaction,
      };
    });
  };

  const speakAssistantMessage = (messageId: string, text: string, options: { autoResume?: boolean } = {}) => {
    if (!supportsSpeech) {
      return;
    }

    if (speakingMessageId === messageId) {
      cancelSpeak();
      setSpeakingMessageId(null);
      return;
    }

    cancelSpeak();
    setSpeakingMessageId(messageId);
    currentSpokenTextRef.current = text;
    const finalize = () => {
      setSpeakingMessageId((current) => (current === messageId ? null : current));
      currentSpokenTextRef.current = '';
      if (options.autoResume && isVoiceMode && !isListening && !isSending) {
        startListening({
          onInterim: (text) => setPromptDraft(text),
          onFinal: async (text) => {
            if (!text.trim()) {
              setPromptDraft('');
              return;
            }

            setPromptDraft('');
            const didSend = await sendPrompt(text, {
              appendUserMessage: true,
              speakReply: true,
              autoListenAfterSpeak: true,
              requestMessage: buildComposerRequestMessage(text),
            });
            if (didSend) {
              clearAttachments();
            }
          },
          onError: (message) => {
            setVoiceError(`Voice input error: ${message}`);
            setIsVoiceMode(false);
          },
        });
      }
    };

    const started = speak(text, {
      onEnd: finalize,
      onError: finalize,
    });

    if (!started) {
      setSpeakingMessageId((current) => (current === messageId ? null : current));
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
      cancelSpeak();
      currentSpokenTextRef.current = '';
      setIsVoiceMode(false);
      setPromptDraft(lastTypedDraftRef.current);
      return;
    }

    setIsVoiceMode(true);
    lastTypedDraftRef.current = promptDraft;

    startListening({
      onInterim: (text) => {
        setPromptDraft(text);
      },
      onFinal: async (text) => {
        if (!text.trim()) {
          setPromptDraft(lastTypedDraftRef.current);
          return;
        }

        setPromptDraft('');
        const didSend = await sendPrompt(text, {
          appendUserMessage: true,
          speakReply: true,
          autoListenAfterSpeak: true,
          requestMessage: buildComposerRequestMessage(text),
        });
        if (didSend) {
          clearAttachments();
        }
      },
      onError: (message) => {
        setVoiceError(`Voice input error: ${message}`);
        setPromptDraft(lastTypedDraftRef.current);
        setIsVoiceMode(false);
      },
    });
  };

  const markCopied = (messageId: string) => {
    setCopiedMessageId(messageId);

    if (copiedResetTimeoutRef.current) {
      window.clearTimeout(copiedResetTimeoutRef.current);
    }

    copiedResetTimeoutRef.current = window.setTimeout(() => {
      setCopiedMessageId((current) => (current === messageId ? null : current));
    }, 2000);
  };

  const shareAssistantMessage = async (messageId: string, content: string) => {
    if (typeof window === 'undefined') {
      return;
    }

    const sharePayload = {
      title: 'Manas AI Response',
      text: content,
    };

    try {
      if (navigator.share) {
        await navigator.share(sharePayload);
        return;
      }
    } catch {
      // Fall through to clipboard share.
    }

    try {
      await navigator.clipboard.writeText(content);
      markCopied(messageId);
    } catch {
      // No-op when clipboard is unavailable.
    }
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

  const selectedProviderId =
    runtimeSettings.mode === 'offline'
      ? 'offline-ollama'
      : runtimeSettings.onlineProvider;

  const sendPrompt = async (rawMessage: string, options: SendPromptOptions = {}) => {
    const message = rawMessage;
    if (!message.trim() || isSending) {
      return false;
    }

    if (isSpeaking && isStopCommand(message)) {
      cancelSpeak();
      setSpeakingMessageId(null);
      setPromptDraft('');
      return false;
    }

    const requestMessage = options.requestMessage ?? message;

    const shouldAppendUserMessage = options.appendUserMessage !== false;
    const userGeminiApiKey = runtimeSettings.geminiApiKey.trim();
    const userOllamaCloudApiKey = runtimeSettings.ollamaCloudApiKey.trim();

    let conversationId = activeChatId;
    let conversationTitle = activeChatTitle;
    let conversationCreatedAt = activeChatCreatedAt;

    if (selectedProviderId === 'gemini' && !userGeminiApiKey) {
      const assistantMessage = buildTimedMessage('assistant', 'Google model requires your Gemini API key. Open Settings, paste your Gemini API key, save, and try again.');
      const nextMessages = [...messages, assistantMessage];
      setMessages(nextMessages);
      persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);
      return false;
    }

    if (selectedProviderId === 'ollama-cloud' && !userOllamaCloudApiKey) {
      const assistantMessage = buildTimedMessage('assistant', 'Ollama Cloud model requires your API key. Open Settings, paste your API key, save, and try again.');
      const nextMessages = [...messages, assistantMessage];
      setMessages(nextMessages);
      persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);
      return false;
    }

    if (selectedProviderId === 'offline-ollama') {
      const preflight = await checkOfflineOllamaPreflight(selectedModelId);
      if (!preflight.ok) {
        const assistantMessage = buildTimedMessage('assistant', preflight.detail);
        const nextMessages = [...messages, assistantMessage];
        setMessages(nextMessages);
        persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);
        return false;
      }
    }

    const sessionResult = supabase ? await supabase.auth.getSession() : null;
    const accessToken = sessionResult?.data.session?.access_token ?? '';

    if (!accessToken) {
      router.push('/login');
      return false;
    }

    shouldSnapToBottomRef.current = true;

    if (!conversationId) {
      conversationId = buildConversationId();
      conversationCreatedAt = new Date().toISOString();
      setActiveChatId(conversationId);
      setActiveChatCreatedAt(conversationCreatedAt);
    }

    let nextMessages = [...messages];

    if (shouldAppendUserMessage) {
      const userMessage = buildTimedMessage('user', message);
      nextMessages = [...nextMessages, userMessage];

      const generatedTitle = createConversationTitleFromMessages(nextMessages);
      conversationTitle = generatedTitle;
      setActiveChatTitle(generatedTitle);

      setMessages(nextMessages);
      persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);
    }

    setIsSending(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: requestMessage,
          user_message: message,
          provider: selectedProviderId,
          model: selectedModelId,
          gemini_api_key: selectedProviderId === 'gemini' ? userGeminiApiKey : undefined,
          ollama_cloud_api_key: selectedProviderId === 'ollama-cloud' ? userOllamaCloudApiKey : undefined,
          assistant_feedback: buildAssistantFeedbackHints(),
          web_search: webSearchEnabled,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        router.push('/login');
        return false;
      }

      const payload = await response.json().catch(() => ({} as { reply?: string; detail?: string }));

      if (!response.ok) {
        const failureMessage = payload?.detail ?? 'Unable to get a response right now.';
        const assistantMessage = buildTimedMessage('assistant', toAssistantErrorMessage(response.status, failureMessage));
        nextMessages = [...nextMessages, assistantMessage];
        setMessages(nextMessages);
        persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);
        return false;
      }

      const assistantReply = typeof payload?.reply === 'string' ? payload.reply : '';
      const assistantMessage = buildTimedMessage(
        'assistant',
        assistantReply.trim().length > 0 ? assistantReply : 'I could not generate a response this time. Please try again.',
      );
      nextMessages = [...nextMessages, assistantMessage];
      setMessages(nextMessages);
      persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);

      if (options.speakReply) {
        speakAssistantMessage(assistantMessage.id, assistantMessage.content, {
          autoResume: options.autoListenAfterSpeak,
        });
      }

      if (!isIncognito && shouldAppendUserMessage) {
        autoCreateReminderFromConversation({
          userMessage: message,
          assistantReply,
        });
      }

      return true;
    } catch {
      const failureMessage = 'Network error while contacting Manas AI. Please try again.';
      const assistantMessage = buildTimedMessage('assistant', toAssistantErrorMessage(502, failureMessage));
      nextMessages = [...nextMessages, assistantMessage];
      setMessages(nextMessages);
      persistConversationSnapshot(conversationId, conversationTitle, conversationCreatedAt, nextMessages);
      return false;
    } finally {
      setIsSending(false);
    }
  };

  const sendPromptRef = useRef(sendPrompt);

  useEffect(() => {
    sendPromptRef.current = sendPrompt;
  });

  const handleRetryForAssistant = async (assistantIndex: number) => {
    if (isSending) {
      return;
    }

    let sourceUserPrompt = '';
    for (let index = assistantIndex - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === 'user') {
        sourceUserPrompt = messages[index].content;
        break;
      }
    }

    if (!sourceUserPrompt) {
      return;
    }

    await sendPrompt(sourceUserPrompt, {
      appendUserMessage: false,
      requestMessage: buildComposerRequestMessage(sourceUserPrompt),
    });
  };

  const handleSendPrompt = async () => {
    if (!hasPromptText || isSending) {
      return;
    }

    const message = promptDraft;
    setPromptDraft('');
    const didSend = await sendPrompt(message, {
      appendUserMessage: true,
      requestMessage: buildComposerRequestMessage(message),
    });
    if (didSend) {
      clearAttachments();
    }
  };

  useEffect(() => {
    if (!isVoiceMode || !supportsRecognition) {
      return;
    }

    if (isListening || isSpeaking || isSending) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      startListening({
        onInterim: (text) => setPromptDraft(text),
        onFinal: async (text) => {
          if (!text.trim()) {
            return;
          }

          setPromptDraft('');
          const didSend = await sendPromptRef.current(text, {
            appendUserMessage: true,
            speakReply: true,
            autoListenAfterSpeak: true,
            requestMessage: buildComposerRequestMessage(text),
          });
          if (didSend) {
            clearAttachments();
          }
        },
        onError: (message) => {
          setVoiceError(`Voice input error: ${message}`);
          setPromptDraft(lastTypedDraftRef.current);
          setIsVoiceMode(false);
        },
      });
    }, 350);

    return () => window.clearTimeout(timeoutId);
  }, [buildComposerRequestMessage, isListening, isSending, isSpeaking, isVoiceMode, startListening, supportsRecognition]);

  useEffect(() => {
    const shouldAutoScroll = shouldSnapToBottomRef.current || isNearBottom || isSending;

    if (!shouldAutoScroll) {
      return;
    }

    window.requestAnimationFrame(() => {
      scrollMessagesToBottom(shouldSnapToBottomRef.current ? 'auto' : 'smooth');
      shouldSnapToBottomRef.current = false;
    });
  }, [messages, isNearBottom, isSending]);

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

  useEffect(() => {
    if (!hasConversation) {
      setIsComposerVisible(true);
      previousScrollTopRef.current = 0;
      return;
    }

    previousScrollTopRef.current = messageListRef.current?.scrollTop ?? 0;
  }, [hasConversation]);

  useEffect(() => {
    const syncSettings = () => {
      setRuntimeSettings(loadRuntimeSettings(userId ?? null));
      setHasHydratedSettings(true);
    };

    syncSettings();

    const key = runtimeSettingsStorageKey(userId ?? null);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === key) {
        syncSettings();
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [userId]);

  useEffect(() => {
    try {
      const hasSavedNotice = window.sessionStorage.getItem(SETTINGS_SAVED_NOTICE_KEY) === '1';
      if (!hasSavedNotice) {
        return;
      }

      window.sessionStorage.removeItem(SETTINGS_SAVED_NOTICE_KEY);
      setPendingSettingsSavedNotice(true);
    } catch {
      return;
    }
  }, []);

  const selectedModelId =
    runtimeSettings.mode === 'offline'
      ? runtimeSettings.offlineOllamaModel
      : runtimeSettings.onlineProvider === 'gemini'
        ? runtimeSettings.onlineGeminiModel
        : runtimeSettings.onlineProvider === 'manas-ai'
          ? runtimeSettings.onlineManasModel
          : runtimeSettings.onlineOllamaModel;

  const selectedProviderDisplay =
    runtimeSettings.mode === 'offline'
      ? 'Local Ollama'
      : runtimeSettings.onlineProvider === 'gemini'
        ? 'Google'
        : runtimeSettings.onlineProvider === 'manas-ai'
          ? 'Manas AI'
          : 'Ollama Cloud';

  const selectedModelDisplay =
    runtimeSettings.mode === 'offline'
      ? (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        offlineOllamaModelMetaById.get(selectedModelId as any)?.label ?? selectedModelId
      )
      : runtimeSettings.onlineProvider === 'gemini'
        ? (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          geminiModelMetaById.get(selectedModelId as any)?.label ?? selectedModelId
        )
        : runtimeSettings.onlineProvider === 'manas-ai'
          ? (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            manasModelMetaById.get(selectedModelId as any)?.label ?? selectedModelId
          )
          : (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ollamaCloudModelMetaById.get(selectedModelId as any)?.label ?? selectedModelId
          );

  useEffect(() => {
    if (!hasHydratedSettings) {
      return;
    }

    const modelNoticeKey = `${selectedProviderDisplay}|${selectedModelDisplay}`;

    if (previousModelNoticeKeyRef.current === null) {
      if (pendingSettingsSavedNotice) {
        setNoticeQueue((prev) => [...prev, 'settings', 'model']);
        setPendingSettingsSavedNotice(false);
      }

      previousModelNoticeKeyRef.current = modelNoticeKey;
      return;
    }

    if (previousModelNoticeKeyRef.current !== modelNoticeKey) {
      previousModelNoticeKeyRef.current = modelNoticeKey;
      setNoticeQueue((prev) => [...prev, 'model']);
    }
  }, [hasHydratedSettings, pendingSettingsSavedNotice, selectedProviderDisplay, selectedModelDisplay]);

  useEffect(() => {
    if (!isVoiceMode || !supportsRecognition) {
      return;
    }

    if (!isSpeaking || isListening || isSending) {
      return;
    }

    const now = Date.now();
    if (now - lastBargeInAtRef.current < 1200) {
      return;
    }

    lastBargeInAtRef.current = now;

    startListening({
      onInterim: (text) => {
        if (!isSpeaking) {
          return;
        }

        const action = getBargeInAction(text, currentSpokenTextRef.current);
        if (action.kind === 'ignore') {
          return;
        }

        if (action.kind === 'prompt') {
          setPromptDraft(action.text);
        } else {
          setPromptDraft('');
        }

        cancelSpeak();
        currentSpokenTextRef.current = '';
      },
      onFinal: async (text) => {
        const action = getBargeInAction(text, currentSpokenTextRef.current);
        if (action.kind === 'ignore') {
          return;
        }

        cancelSpeak();
        currentSpokenTextRef.current = '';

        if (action.kind === 'command') {
          setPromptDraft('');
          return;
        }

        setPromptDraft('');
        const didSend = await sendPromptRef.current(action.text, {
          appendUserMessage: true,
          speakReply: true,
          autoListenAfterSpeak: true,
          requestMessage: buildComposerRequestMessage(action.text),
        });
        if (didSend) {
          clearAttachments();
        }
      },
      onError: (message) => {
        setVoiceError(`Voice input error: ${message}`);
      },
    });
  }, [
    cancelSpeak,
    isListening,
    isSending,
    isSpeaking,
    isVoiceMode,
    buildComposerRequestMessage,
    startListening,
    supportsRecognition,
  ]);

  useEffect(() => {
    if (activeNotice || noticeQueue.length === 0) {
      return;
    }

    const [nextNotice, ...remaining] = noticeQueue;
    setActiveNotice(nextNotice);
    setNoticeQueue(remaining);
    setNoticeAnimationToken((token) => token + 1);
  }, [activeNotice, noticeQueue]);

  useEffect(() => {
    if (!activeNotice) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setActiveNotice(null);
    }, 2000);

    return () => window.clearTimeout(timeoutId);
  }, [activeNotice]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') {
        if (copiedResetTimeoutRef.current) {
          window.clearTimeout(copiedResetTimeoutRef.current);
        }
      }

      cancelSpeak();
      stopListening();
    };
  }, [cancelSpeak, stopListening]);

  const toggleIncognitoMode = () => {
    toggleIncognito();
  };

  return (
    <div className="relative h-screen overflow-hidden bg-[#060607] text-white">
      {isIncognito ? (
        <>
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-[7px] z-[70] rounded-[24px] border',
              isLightTheme
                ? 'border-cyan-400/65 shadow-[0_0_0_1px_rgba(56,189,248,0.2),0_0_42px_rgba(59,130,246,0.35),inset_0_0_28px_rgba(59,130,246,0.08)]'
                : 'border-blue-400/45 shadow-[0_0_0_1px_rgba(59,130,246,0.2),0_0_38px_rgba(37,99,235,0.35),inset_0_0_20px_rgba(29,78,216,0.16)]',
            )}
          />
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-x-8 top-[7px] z-[70] h-[2px] rounded-full',
              isLightTheme
                ? 'bg-[linear-gradient(90deg,rgba(34,211,238,0),rgba(34,211,238,0.85),rgba(59,130,246,0.9),rgba(34,211,238,0.85),rgba(34,211,238,0))]'
                : 'bg-[linear-gradient(90deg,rgba(59,130,246,0),rgba(59,130,246,0.9),rgba(99,102,241,0.95),rgba(59,130,246,0.9),rgba(59,130,246,0))]',
            )}
          />
        </>
      ) : null}

      <div className="relative z-10 mx-auto flex h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="new" onNewChat={handleNewChat} />

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-5 sm:px-8 lg:px-14">
          {activeNotice ? (
            <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2">
              {activeNotice === 'settings' ? (
                <div
                  key={`settings-${noticeAnimationToken}`}
                  className="inline-flex items-center gap-2 rounded-full border border-emerald-300/45 bg-emerald-400/16 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 shadow-[0_8px_22px_rgba(16,185,129,0.16)] will-change-transform"
                  style={{ animation: 'topNoticeLine 2s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-200" aria-hidden="true" />
                  <span>Settings saved</span>
                </div>
              ) : (
                <div
                  key={`model-${noticeAnimationToken}`}
                  className="inline-flex items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-400/12 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.09em] text-cyan-100/95 shadow-[0_8px_22px_rgba(6,182,212,0.14)] will-change-transform"
                  style={{ animation: 'topNoticeLine 2s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-200" aria-hidden="true" />
                  <span>Manas AI uses {selectedProviderDisplay} / {selectedModelDisplay}</span>
                </div>
              )}
            </div>
          ) : null}

          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            <header className="flex items-center justify-end gap-2 pb-8 pt-2 text-sm text-white/70">
              <div className="group relative">
                <ThemeToggle className="h-8 w-8" />
                <span className="pointer-events-none absolute left-1/2 top-[calc(100%+0.42rem)] z-30 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/15 bg-[#10141c]/95 px-2 py-1 text-xs text-white/95 opacity-0 shadow-lg transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                  Theme
                </span>
              </div>

              <div className="group relative">
                <button
                  type="button"
                  onClick={toggleIncognitoMode}
                  aria-pressed={isIncognito}
                  aria-label={isIncognito ? 'Disable incognito mode' : 'Enable incognito mode'}
                  className={cn(
                    'incognito-btn inline-flex h-8 w-8 items-center justify-center rounded-md border text-white/90 transition duration-300 [transition-timing-function:cubic-bezier(0.165,0.85,0.45,1)]',
                    isIncognito
                      ? 'border-amber-300/60 bg-amber-400/14 shadow-[0_0_14px_rgba(251,191,36,0.2)]'
                      : 'border-white/15 bg-white/5 hover:bg-white/10',
                  )}
                >
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <g className="incognito-eyes">
                      <path d="M6.99951 8.66672C7.5518 8.66672 7.99951 9.11443 7.99951 9.66672C7.9993 10.2188 7.55166 10.6667 6.99951 10.6667C6.44736 10.6667 5.99973 10.2188 5.99951 9.66672C5.99951 9.11443 6.44723 8.66672 6.99951 8.66672Z" />
                      <path d="M12.9995 8.66672C13.5518 8.66672 13.9995 9.11443 13.9995 9.66672C13.9993 10.2188 13.5517 10.6667 12.9995 10.6667C12.4474 10.6667 11.9997 10.2188 11.9995 9.66672C11.9995 9.11443 12.4472 8.66672 12.9995 8.66672Z" />
                    </g>
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M10 2C14.326 2.00018 17.9998 5.67403 18 10V17.3123C17.9997 17.5427 17.8411 17.8079 17.6172 17.8623C17.3932 17.9165 17.1614 17.7456 17.0557 17.5408C16.7805 17.007 16.3658 16.5937 16.062 16.2878C15.7793 16.0034 15.4503 15.8338 14.9771 15.8337C14.2092 15.8339 13.4371 16.3862 12.9487 17.53C12.8701 17.7138 12.6887 17.8621 12.4888 17.8623C12.2888 17.8623 12.1076 17.7138 12.0288 17.53C11.5404 16.386 10.7674 15.8339 9.99951 15.8337C9.23161 15.8339 8.45959 16.386 7.97119 17.53C7.89253 17.7138 7.71118 17.8621 7.51123 17.8623C7.31122 17.8623 7.13006 17.7138 7.05127 17.53C6.56296 16.3862 5.78982 15.834 5.02197 15.8337C4.54861 15.8338 4.21974 16.0032 3.93701 16.2878C3.63309 16.5937 3.21952 17.0715 2.94434 17.6055C2.83865 17.8103 2.60589 17.9165 2.38184 17.8623C2.15801 17.8079 2.00033 17.6073 2 17.377V10C2.00018 5.67403 5.67403 2.00018 10 2ZM10 3C6.22631 3.00018 3.00018 6.22631 3 10V15.8633C3.0205 15.8414 3.20696 15.6049 3.22803 15.5837C3.67524 15.1336 4.251 14.8338 5.02197 14.8337C6.03838 14.8341 6.90232 15.4025 7.51025 16.2937C8.11828 15.4018 8.9824 14.8338 9.99951 14.8337C11.0163 14.8338 11.8798 15.4022 12.4878 16.2937C13.0959 15.4018 13.9601 14.8339 14.9771 14.8337C15.7481 14.8338 16.3247 15.1336 16.772 15.5837C16.772 15.5837 16.9796 15.812 17 15.8337V10C16.9998 6.22631 13.7737 3.00018 10 3Z"
                    />
                  </svg>
                </button>
                <span className="pointer-events-none absolute left-1/2 top-[calc(100%+0.42rem)] z-30 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/15 bg-[#10141c]/95 px-2 py-1 text-xs text-white/95 opacity-0 shadow-lg transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                  {isIncognito ? 'Incognito enabled' : 'Incognito mode'}
                </span>
              </div>
            </header>

            <section
              className={cn(
                'relative mx-auto mt-6 flex min-h-0 w-full max-w-3xl flex-1 flex-col',
                hasConversation ? 'justify-start overflow-hidden pb-2' : 'justify-center'
              )}
            >
              {!hasConversation ? (
                <div className="pointer-events-none absolute -inset-x-16 -inset-y-14 z-0 opacity-45 mix-blend-screen">
                  <MobiusLoop className="opacity-70 saturate-[1.2]" />
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_48%,rgba(6,6,7,0.74)_86%)]" />
                </div>
              ) : null}

              {hasConversation ? (
                <div className="relative z-10 mb-2 flex items-center gap-2 border-b border-white/10 pb-2">
                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 text-white/65 transition hover:bg-white/[0.08] hover:text-white"
                    aria-label="Back to new chat"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-white/45">Current chat</p>
                    <h2 className="truncate text-sm font-semibold text-white/90 sm:text-base">
                      {displayedConversationTitle || 'New conversation'}
                    </h2>
                  </div>
                </div>
              ) : null}

              {hasConversation ? (
                <div
                  ref={messageListRef}
                  onScroll={handleMessagesScroll}
                  className="relative z-10 flex-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain pr-1 pb-4"
                >
                  {messages.map((message, messageIndex) => {
                    const isUserMessage = message.role === 'user';

                    return (
                      <div
                        key={message.id}
                        className={cn('flex w-full items-start gap-2.5', isUserMessage ? 'justify-end' : 'justify-start')}
                      >
                        {!isUserMessage ? (
                          <div className="relative mt-1 h-8 w-8 shrink-0 overflow-hidden rounded-full border border-cyan-300/35 bg-[#11151d] shadow-[0_0_14px_rgba(6,182,212,0.2)]">
                            <Image
                              src="/brand/manas-ai-logo.png"
                              alt="Manas AI"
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

                          {!isUserMessage ? (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => shareAssistantMessage(message.id, message.content)}
                                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                                aria-label="Share response"
                              >
                                {copiedMessageId === message.id ? <Check className="h-3 w-3" /> : <Share2 className="h-3 w-3" />}
                                <span>{copiedMessageId === message.id ? 'Copied' : 'Share'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => speakAssistantMessage(message.id, message.content)}
                                disabled={!supportsSpeech}
                                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                                aria-label="Read response aloud"
                              >
                                {speakingMessageId === message.id ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                                <span>{speakingMessageId === message.id ? 'Stop' : 'Voice'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setAssistantReaction(message.id, 'like')}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition',
                                  assistantReactions[message.id] === 'like'
                                    ? 'border-emerald-300/45 bg-emerald-400/16 text-emerald-100'
                                    : 'border-white/10 bg-white/[0.03] text-white/70 hover:bg-white/[0.08] hover:text-white'
                                )}
                                aria-label="Like response"
                              >
                                <ThumbsUp className="h-3 w-3" />
                                <span>Like</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setAssistantReaction(message.id, 'dislike')}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition',
                                  assistantReactions[message.id] === 'dislike'
                                    ? 'border-rose-300/45 bg-rose-400/14 text-rose-100'
                                    : 'border-white/10 bg-white/[0.03] text-white/70 hover:bg-white/[0.08] hover:text-white'
                                )}
                                aria-label="Dislike response"
                              >
                                <ThumbsDown className="h-3 w-3" />
                                <span>Dislike</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRetryForAssistant(messageIndex)}
                                disabled={isSending}
                                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label="Retry response"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Retry</span>
                              </button>
                            </div>
                          ) : null}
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
              ) : null}

              {hasConversation && !isNearBottom ? (
                <div
                  className={cn(
                    'pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4 transition-all duration-200',
                    isComposerVisible ? 'bottom-[5.4rem]' : 'bottom-4',
                  )}
                >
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

              {!hasConversation ? (
                <div className="relative z-10 animate-rise">
                {isIncognito ? (
                  <>
                    <span className="mb-3 inline-flex items-center rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-1 text-xs font-medium tracking-wide text-amber-100">
                      Incognito chat
                    </span>
                    <p className="mb-2 flex items-center gap-2 text-2xl text-white/90 sm:text-3xl">
                      <InfinityGradientMark className="h-5 w-10 drop-shadow-[0_0_10px_rgba(56,189,248,0.35)]" />
                      You&apos;re incognito
                    </p>
                    <h1 className="text-4xl font-semibold leading-tight text-white sm:text-5xl">How can I help you today?</h1>
                  </>
                ) : (
                  <>
                    <p className="mb-2 flex items-center gap-2 text-2xl text-white/90 sm:text-3xl">
                      <InfinityGradientMark className="h-5 w-10 drop-shadow-[0_0_10px_rgba(56,189,248,0.35)]" />
                      {greetingName ? `Hi ${greetingName}` : 'Hi there'}
                    </p>
                    <h1 className="text-4xl font-semibold leading-tight text-white sm:text-5xl">Where should we start?</h1>
                  </>
                )}
                </div>
              ) : null}

              <div
                className={cn(
                  'rounded-[20px] border border-white/10 shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.35),0_0_0_0.5px_rgba(255,255,255,0.08)] transition-all duration-200 hover:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.4),0_0_0_0.5px_rgba(255,255,255,0.16)] focus-within:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.5),0_0_0_0.5px_rgba(255,255,255,0.2)]',
                  hasConversation
                    ? cn(
                        'relative z-20 bg-[#121419]/95',
                        isComposerVisible
                          ? 'mt-2 max-h-[13rem] translate-y-0 overflow-visible border-white/10 opacity-100'
                          : 'pointer-events-none mt-0 max-h-0 translate-y-2 overflow-hidden border-transparent opacity-0'
                      )
                    : 'relative z-10 animate-rise-delayed mt-8 overflow-visible bg-[#121419]/90'
                )}
              >
                <div className={cn('flex flex-col', hasConversation ? 'm-2.5 gap-2' : 'm-3.5 gap-3')}>
                  <div className="relative">
                    <textarea
                      aria-label="Write your prompt to Manas"
                      value={promptDraft}
                      onChange={(event) => setPromptDraft(event.target.value)}
                      onFocus={() => {
                        setIsComposerVisible(true);
                        if (isVoiceMode || isListening) {
                          stopListening();
                          cancelSpeak();
                          setIsVoiceMode(false);
                          setVoiceError(null);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault();
                          handleSendPrompt();
                        }
                      }}
                      placeholder="How can I help you today?"
                      className={cn(
                        'w-full resize-none bg-transparent pl-[6px] pt-[6px] text-white/90 placeholder:text-white/35 outline-none',
                        hasConversation ? 'min-h-[2.2rem] max-h-40 text-[0.95rem]' : 'min-h-[3rem] max-h-96 text-base'
                      )}
                      rows={hasConversation ? 1 : 2}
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

                    <div className="flex items-center gap-2">
                      <ModelSelector />
                      {runtimeSettings.mode === 'offline' ? (
                        <Link href="/offline-help" className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/20 bg-emerald-400/[0.04] px-2 py-1 text-xs font-semibold text-emerald-100 hover:bg-emerald-400/[0.08]">
                          <HelpCircle className="h-4 w-4 text-emerald-200" />
                          <span className="hidden sm:inline">Help</span>
                        </Link>
                      ) : null}
                    </div>

                    {hasPromptText || isSending ? (
                      <button
                        className="inline-flex h-8 items-center justify-center rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 text-cyan-100 transition hover:bg-cyan-400/20"
                        aria-label="Send message"
                        type="button"
                        disabled={!hasPromptText || isSending}
                        onClick={handleSendPrompt}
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
                        type="button"
                        onClick={handleVoiceToggle}
                        aria-pressed={isVoiceActive}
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

              {isIncognito ? (
                <p className="relative z-10 mx-auto mt-5 max-w-2xl text-center text-sm text-white/55">
                  Incognito chats are not saved, not added to memory, and not used for personalization.
                </p>
              ) : null}
            </section>
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes topNoticeLine {
          0% {
            opacity: 0;
            transform: translateY(-10px) scale(0.97);
            filter: blur(0.4px);
          }

          14% {
            opacity: 1;
            transform: translateY(0) scale(1);
            filter: blur(0);
          }

          76% {
            opacity: 1;
            transform: translateY(0) scale(1);
            filter: blur(0);
          }

          100% {
            opacity: 0;
            transform: translateY(-7px) scale(0.985);
            filter: blur(0.3px);
          }
        }
      `}</style>
    </div>
  );
}
