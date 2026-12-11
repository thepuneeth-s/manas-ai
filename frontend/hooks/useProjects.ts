'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { type ProjectChatMessageRole, type ProjectConversation, type ProjectWorkspace } from '@/lib/projectsData';
import { loadRuntimeSettings } from '@/lib/runtimeSettings';
import { supabase } from '@/lib/supabase';
import { removeRecentChatsByProjectId, removeRecentChatsByTitles } from '@/lib/chatHistory';
import { MANAS_LOCAL_DATA_UPDATED_EVENT, notifyLocalDataUpdated } from '@/lib/localDataEvents';
import { checkOfflineOllamaPreflight } from '@/lib/offlineOllamaPreflight';
import { useUserStore } from '@/store/userStore';

const PROJECTS_STORAGE_KEY = 'manas:projects:v1';
type CreateProjectInput = {
  name: string;
  goal: string;
};

type RealtimeProjectOptions = {
  userId?: string | null;
  requestMessage?: string;
  webSearchEnabled?: boolean;
};

function calculateProjectProgress(project: ProjectWorkspace) {
  if (project.status === 'completed') {
    return 100;
  }

  const conversationCount = project.conversations.length;
  if (conversationCount === 0) {
    return 0;
  }

  const totalMessages = project.conversations.reduce((sum, conversation) => sum + conversation.messages.length, 0);
  const userMessages = project.conversations.reduce(
    (sum, conversation) => sum + conversation.messages.filter((message) => message.role === 'user').length,
    0,
  );
  const averageMessagesPerConversation = totalMessages / conversationCount;

  const conversationScore = Math.min(45, conversationCount * 12);
  const messageVolumeScore = Math.min(35, totalMessages * 2.5);
  const interactionScore = Math.min(10, userMessages * 2);
  const depthScore = Math.min(10, Math.round(averageMessagesPerConversation * 1.8));

  const progressCap = project.status === 'at-risk' ? 85 : 95;
  return Math.max(1, Math.min(progressCap, Math.round(conversationScore + messageVolumeScore + interactionScore + depthScore)));
}

function compactConversationText(value: string, maxLength: number) {
  const compact = value.replace(/\s+/g, ' ').trim();
  if (!compact) {
    return '';
  }

  if (compact.length <= maxLength) {
    return compact;
  }

  return `${compact.slice(0, maxLength).trimEnd()}...`;
}

function collectRecentProjectMessages(project: ProjectWorkspace, limit = 16) {
  const result: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (const conversation of project.conversations) {
    for (let index = conversation.messages.length - 1; index >= 0; index -= 1) {
      const message = conversation.messages[index];
      result.push({ role: message.role, content: message.content });
      if (result.length >= limit) {
        return result;
      }
    }
  }

  return result;
}

function deriveProjectMemorySummary(project: ProjectWorkspace) {
  const recentMessages = collectRecentProjectMessages(project, 24);
  const recentUserMessages = recentMessages
    .filter((message) => message.role === 'user')
    .map((message) => compactConversationText(message.content, 120))
    .filter(Boolean);

  if (recentUserMessages.length === 0) {
    return project.memorySummary;
  }

  const uniqueFocus = Array.from(new Set(recentUserMessages)).slice(0, 2);
  return `Live project memory from ${project.conversations.length} chat threads. Latest focus: ${uniqueFocus.join(' | ')}`;
}

function deriveProjectAiNotes(project: ProjectWorkspace) {
  const recentMessages = collectRecentProjectMessages(project, 28);
  const totalMessages = project.conversations.reduce((sum, conversation) => sum + conversation.messages.length, 0);
  const userMessages = recentMessages
    .filter((message) => message.role === 'user')
    .map((message) => compactConversationText(message.content, 96))
    .filter(Boolean);

  if (userMessages.length === 0) {
    return project.aiNotes;
  }

  const latestFocus = userMessages[0];

  return [
    `Conversation coverage: ${project.conversations.length} threads, ${totalMessages} total messages tracked in project memory.`,
    `Latest focus area: ${latestFocus}`,
    'Next step: convert the latest assistant guidance into concrete reminders and milestone checkpoints.',
  ];
}

function deriveProjectReminderSuggestions(project: ProjectWorkspace) {
  const recentMessages = collectRecentProjectMessages(project, 16);
  const latestUserPrompt = recentMessages.find((message) => message.role === 'user');
  const latestTopic = compactConversationText(latestUserPrompt?.content ?? '', 84);

  if (!latestTopic) {
    return project.reminderSuggestions;
  }

  return [
    {
      id: `${project.id}-auto-reminder-review`,
      title: 'Review latest project action plan',
      description: `Revisit the latest focus and convert it to actionable tasks: ${latestTopic}`,
      hoursAhead: 8,
      priority: 'medium' as const,
    },
    {
      id: `${project.id}-auto-reminder-milestone`,
      title: 'Milestone checkpoint follow-up',
      description: `Check execution progress for: ${latestTopic}`,
      hoursAhead: 24,
      priority: 'high' as const,
    },
  ];
}

function withDerivedProjectMetrics(project: ProjectWorkspace): ProjectWorkspace {
  const hasConversationHistory = project.conversations.some((conversation) => conversation.messages.length > 0);

  return {
    ...project,
    progress: calculateProjectProgress(project),
    memorySummary: hasConversationHistory ? deriveProjectMemorySummary(project) : project.memorySummary,
    memoryLastUpdated: hasConversationHistory ? 'just now' : project.memoryLastUpdated,
    aiNotes: hasConversationHistory ? deriveProjectAiNotes(project) : project.aiNotes,
    reminderSuggestions: hasConversationHistory ? deriveProjectReminderSuggestions(project) : project.reminderSuggestions,
  };
}

function normalizeProjects(projects: ProjectWorkspace[]) {
  return projects.map((project) => withDerivedProjectMetrics(project));
}

function sanitizeStoredProjects(raw: unknown) {
  if (!Array.isArray(raw)) {
    return null;
  }

  const minimalShapeValid = raw.every(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      typeof (item as { name?: unknown }).name === 'string' &&
      Array.isArray((item as { conversations?: unknown[] }).conversations),
  );

  if (!minimalShapeValid) {
    return null;
  }

  return raw as ProjectWorkspace[];
}

function toProjectSlug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatTime(value: Date) {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(value);
}

function formatDueDate(daysAhead: number) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  }).format(new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000));
}

function buildDefaultProject({ name, goal }: CreateProjectInput, existingProjects: ProjectWorkspace[]) {
  const normalizedName = name.trim();
  const baseId = toProjectSlug(normalizedName) || 'new-project';

  let projectId = baseId;
  let counter = 1;
  const existingIds = new Set(existingProjects.map((project) => project.id));

  while (existingIds.has(projectId)) {
    projectId = `${baseId}-${counter}`;
    counter += 1;
  }

  const normalizedGoal = goal.trim();
  const promptNote = normalizedGoal || 'Define goals and scope in the first project chat.';

  return {
    id: projectId,
    name: normalizedName,
    subtitle: normalizedGoal || 'Project goals coming soon',
    updatedAgo: 'just now',
    status: 'active',
    dueDate: formatDueDate(14),
    progress: 0,
    owner: 'You',
    tags: ['project', 'planning'],
    memorySummary: `Project memory will start filling up after a few chats. Primary focus: ${promptNote}`,
    memoryLastUpdated: 'just now',
    instructions: 'Ask clear, contextual questions to keep this project workspace focused and useful.',
    aiNotes: [
      `Goal snapshot: ${promptNote}`,
      'Start with one conversation to create reusable project memory.',
      'Use reminders for milestones and deadlines once tasks are defined.',
    ],
    reminderSuggestions: [
      {
        id: `${projectId}-kickoff-reminder`,
        title: 'Project kickoff checkpoint',
        description: 'Review scope, first milestones, and priority tasks for this project.',
        hoursAhead: 6,
        priority: 'medium',
      },
    ],
    files: [],
    conversations: [],
  } satisfies ProjectWorkspace;
}

function buildConversationId(baseText: string, existingConversations: ProjectConversation[]) {
  const baseSlug = toProjectSlug(baseText) || `chat-${Date.now()}`;
  const existingIds = new Set(existingConversations.map((conversation) => conversation.id));
  let nextId = `chat-${baseSlug}`;
  let counter = 1;

  while (existingIds.has(nextId)) {
    nextId = `chat-${baseSlug}-${counter}`;
    counter += 1;
  }

  return nextId;
}

function persistProjects(nextProjects: ProjectWorkspace[]) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(nextProjects));
  notifyLocalDataUpdated(PROJECTS_STORAGE_KEY);
}

function toProjectAssistantErrorMessage(status: number, detail: string): string {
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

  return 'I could not complete that project request right now. Please try again.';
}

function buildProjectPromptForModel(project: ProjectWorkspace, userPrompt: string, conversation?: ProjectConversation): string {
  const contextLines = [
    `Project name: ${project.name}`,
    `Project subtitle: ${project.subtitle}`,
    `Project status: ${project.status}`,
    `Project instructions: ${project.instructions}`,
    `Project tags: ${project.tags.join(', ')}`,
  ];

  const historyLines: string[] = [];
  if (conversation && conversation.messages.length > 0) {
    const recentMessages = conversation.messages.slice(-8);
    for (const message of recentMessages) {
      historyLines.push(`${message.role === 'user' ? 'User' : 'Assistant'}: ${message.content}`);
    }
  }

  return [
    'You are helping inside a project workspace. Keep answers practical and action-oriented for this project context.',
    ...contextLines,
    historyLines.length > 0 ? `Recent project conversation:\n${historyLines.join('\n')}` : '',
    `Current user message:\n${userPrompt}`,
  ].filter(Boolean).join('\n\n');
}

async function requestRealtimeProjectReply(
  project: ProjectWorkspace,
  userPrompt: string,
  options: RealtimeProjectOptions,
  conversation?: ProjectConversation,
): Promise<string> {
  const runtimeSettings = loadRuntimeSettings(options.userId ?? null);
  const selectedProviderId = runtimeSettings.mode === 'offline' ? 'offline-ollama' : runtimeSettings.onlineProvider;
  const selectedModelId = runtimeSettings.mode === 'offline'
    ? runtimeSettings.offlineOllamaModel
    : runtimeSettings.onlineProvider === 'gemini'
      ? runtimeSettings.onlineGeminiModel
      : runtimeSettings.onlineProvider === 'manas-ai'
        ? runtimeSettings.onlineManasModel
        : runtimeSettings.onlineOllamaModel;

  const userGeminiApiKey = runtimeSettings.geminiApiKey.trim();
  const userOllamaCloudApiKey = runtimeSettings.ollamaCloudApiKey.trim();
  if (selectedProviderId === 'gemini' && !userGeminiApiKey) {
    return 'Google model requires your Gemini API key. Open Settings, paste your Gemini API key, save, and try again.';
  }
  if (selectedProviderId === 'ollama-cloud' && !userOllamaCloudApiKey) {
    return 'Ollama Cloud model requires your API key. Open Settings, paste your API key, save, and try again.';
  }

  if (selectedProviderId === 'offline-ollama') {
    const preflight = await checkOfflineOllamaPreflight(selectedModelId);
    if (!preflight.ok) {
      return preflight.detail;
    }
  }

  const sessionResult = supabase ? await supabase.auth.getSession() : null;
  const accessToken = sessionResult?.data.session?.access_token ?? '';

  if (!accessToken) {
    return 'Your session has expired. Please sign in again.';
  }

  const requestMessage = options.requestMessage?.trim() || userPrompt;
  const promptForModel = buildProjectPromptForModel(project, requestMessage, conversation);

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        message: promptForModel,
        user_message: userPrompt,
        provider: selectedProviderId,
        model: selectedModelId,
        gemini_api_key: selectedProviderId === 'gemini' ? userGeminiApiKey : undefined,
        ollama_cloud_api_key: selectedProviderId === 'ollama-cloud' ? userOllamaCloudApiKey : undefined,
        web_search: options.webSearchEnabled ?? false,
      }),
    });

    const payload = await response.json().catch(() => ({} as { reply?: string; detail?: string }));

    if (!response.ok) {
      return toProjectAssistantErrorMessage(response.status, payload?.detail ?? 'Unable to get a response right now.');
    }

    const assistantReply = typeof payload?.reply === 'string' ? payload.reply : '';
    return assistantReply.trim().length > 0
      ? assistantReply
      : 'I could not generate a response this time. Please try again.';
  } catch {
    return toProjectAssistantErrorMessage(502, 'Network error while contacting Manas AI. Please try again.');
  }
}

export function useProjects() {
  const userId = useUserStore((state) => state.userId);
  const [projects, setProjects] = useState<ProjectWorkspace[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    const hydrateProjects = () => {
      try {
        const rawValue = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
        if (!rawValue) {
          setProjects([]);
          return;
        }

        const parsed = JSON.parse(rawValue) as unknown;
        const storedProjects = sanitizeStoredProjects(parsed);

        if (storedProjects) {
          const normalizedStoredProjects = normalizeProjects(storedProjects);

          setProjects(normalizedStoredProjects);
          const serialized = JSON.stringify(normalizedStoredProjects);
          if (rawValue !== serialized) {
            persistProjects(normalizedStoredProjects);
          }
          return;
        }

        setProjects([]);
      } catch {
        setProjects([]);
      } finally {
        setIsHydrated(true);
      }
    };

    hydrateProjects();

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === PROJECTS_STORAGE_KEY || event.key === `manas:chat-conversations:${userId ?? 'guest'}`) {
        hydrateProjects();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      if (customEvent.detail?.key === `manas:chat-conversations:${userId ?? 'guest'}`) {
        hydrateProjects();
      }
    };

    const onWindowFocus = () => {
      hydrateProjects();
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        hydrateProjects();
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const interval = window.setInterval(hydrateProjects, 20_000);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [userId]);

  const applyProjectsUpdate = useCallback((nextProjects: ProjectWorkspace[]) => {
    const normalized = normalizeProjects(nextProjects);
    setProjects(normalized);
    persistProjects(normalized);
    return normalized;
  }, []);

  const createProject = useCallback(
    (input: CreateProjectInput) => {
      const normalizedName = input.name.trim();
      if (!normalizedName) {
        return null;
      }

      const nextProject = buildDefaultProject({ name: normalizedName, goal: input.goal }, projects);
      const nextProjects = [nextProject, ...projects];

      applyProjectsUpdate(nextProjects);

      return nextProject;
    },
    [applyProjectsUpdate, projects],
  );

  const addProjectConversation = useCallback(
    (projectId: string, prompt: string) => {
      const normalizedPrompt = prompt.trim();
      if (!normalizedPrompt) {
        return null;
      }

      let createdConversation: ProjectConversation | null = null;
      const now = new Date();
      const messageTime = formatTime(now);

      const nextProjects = projects.map((project) => {
        if (project.id !== projectId) {
          return project;
        }

        const title = normalizedPrompt.length > 56 ? `${normalizedPrompt.slice(0, 56).trimEnd()}...` : normalizedPrompt;
        const conversationId = buildConversationId(title, project.conversations);

        createdConversation = {
          id: conversationId,
          title,
          lastMessage: normalizedPrompt,
          lastMessageAgo: 'just now',
          messages: [
            {
              id: `${conversationId}-u-${now.getTime()}`,
              role: 'user',
              content: normalizedPrompt,
              time: messageTime,
            },
            {
              id: `${conversationId}-a-${now.getTime()}`,
              role: 'assistant',
              content:
                'Great start. I created this project thread and captured your request. I can now help you break it into tasks, reminders, and execution steps.',
              time: messageTime,
            },
          ],
        };

        return {
          ...project,
          updatedAgo: 'just now',
          memoryLastUpdated: 'just now',
          conversations: createdConversation ? [createdConversation, ...project.conversations] : project.conversations,
        };
      });

      if (!createdConversation) {
        return null;
      }

      applyProjectsUpdate(nextProjects);

      return createdConversation;
    },
    [applyProjectsUpdate, projects],
  );

  const createRealtimeProjectConversation = useCallback(
    async (projectId: string, prompt: string, options: RealtimeProjectOptions = {}) => {
      const rawPrompt = prompt;
      if (!rawPrompt.trim()) {
        return null;
      }

      const targetProject = projects.find((project) => project.id === projectId);
      if (!targetProject) {
        return null;
      }

      const titleSeed = rawPrompt.replace(/\s+/g, ' ').trim();
      const title = titleSeed.length > 56 ? `${titleSeed.slice(0, 56).trimEnd()}...` : titleSeed;
      const conversationId = buildConversationId(title, targetProject.conversations);
      const now = new Date();
      const messageTime = formatTime(now);
      const assistantReply = await requestRealtimeProjectReply(targetProject, rawPrompt, options);

      const createdConversation: ProjectConversation = {
        id: conversationId,
        title,
        lastMessage: titleSeed,
        lastMessageAgo: 'just now',
        messages: [
          {
            id: `${conversationId}-u-${now.getTime()}`,
            role: 'user',
            content: rawPrompt,
            time: messageTime,
          },
          {
            id: `${conversationId}-a-${now.getTime()}`,
            role: 'assistant',
            content: assistantReply,
            time: messageTime,
          },
        ],
      };

      const nextProjects = projects.map((project) => {
        if (project.id !== projectId) {
          return project;
        }

        return {
          ...project,
          updatedAgo: 'just now',
          memoryLastUpdated: 'just now',
          conversations: [createdConversation, ...project.conversations],
        };
      });

      applyProjectsUpdate(nextProjects);
      return createdConversation;
    },
    [applyProjectsUpdate, projects],
  );

  const appendToConversation = useCallback(
    (projectId: string, chatId: string, prompt: string) => {
      const normalizedPrompt = prompt.trim();
      if (!normalizedPrompt) {
        return null;
      }

      let messageAdded = false;
      const now = new Date();
      const messageTime = formatTime(now);

      const nextProjects = projects.map((project) => {
        if (project.id !== projectId) {
          return project;
        }

        const nextConversations = project.conversations.map((conversation) => {
          if (conversation.id !== chatId) {
            return conversation;
          }

          messageAdded = true;

          const newConversation: ProjectConversation = {
            ...conversation,
            lastMessage: normalizedPrompt,
            lastMessageAgo: 'just now',
            messages: [
              ...conversation.messages,
              {
                id: `${chatId}-u-${now.getTime()}`,
                role: 'user' as ProjectChatMessageRole,
                content: normalizedPrompt,
                time: messageTime,
              },
              {
                id: `${chatId}-a-${now.getTime()}`,
                role: 'assistant' as ProjectChatMessageRole,
                content: 'Saved. I can continue this thread with next actions, milestones, or reminder suggestions.',
                time: messageTime,
              },
            ],
          };

          return newConversation;
        });

        return {
          ...project,
          updatedAgo: messageAdded ? 'just now' : project.updatedAgo,
          memoryLastUpdated: messageAdded ? 'just now' : project.memoryLastUpdated,
          conversations: nextConversations,
        };
      });

      if (!messageAdded) {
        return false;
      }

      applyProjectsUpdate(nextProjects);

      return true;
    },
    [applyProjectsUpdate, projects],
  );

  const appendToConversationRealtime = useCallback(
    async (projectId: string, chatId: string, prompt: string, options: RealtimeProjectOptions = {}) => {
      const rawPrompt = prompt;
      if (!rawPrompt.trim()) {
        return false;
      }

      const targetProject = projects.find((project) => project.id === projectId);
      const targetConversation = targetProject?.conversations.find((conversation) => conversation.id === chatId);
      if (!targetProject || !targetConversation) {
        return false;
      }

      const now = new Date();
      const messageTime = formatTime(now);
      const previewText = rawPrompt.replace(/\s+/g, ' ').trim();
      const assistantReply = await requestRealtimeProjectReply(targetProject, rawPrompt, options, targetConversation);

      let messageAdded = false;

      const nextProjects = projects.map((project) => {
        if (project.id !== projectId) {
          return project;
        }

        const nextConversations = project.conversations.map((conversation) => {
          if (conversation.id !== chatId) {
            return conversation;
          }

          messageAdded = true;

          const updatedConversation: ProjectConversation = {
            ...conversation,
            lastMessage: previewText,
            lastMessageAgo: 'just now',
            messages: [
              ...conversation.messages,
              {
                id: `${chatId}-u-${now.getTime()}`,
                role: 'user' as ProjectChatMessageRole,
                content: rawPrompt,
                time: messageTime,
              },
              {
                id: `${chatId}-a-${now.getTime()}`,
                role: 'assistant' as ProjectChatMessageRole,
                content: assistantReply,
                time: messageTime,
              },
            ],
          };

          return updatedConversation;
        });

        return {
          ...project,
          updatedAgo: messageAdded ? 'just now' : project.updatedAgo,
          memoryLastUpdated: messageAdded ? 'just now' : project.memoryLastUpdated,
          conversations: nextConversations,
        };
      });

      if (!messageAdded) {
        return false;
      }

      applyProjectsUpdate(nextProjects);
      return true;
    },
    [applyProjectsUpdate, projects],
  );

  const renameProjectConversation = useCallback(
    (projectId: string, chatId: string, nextTitle: string) => {
      const normalizedTitle = nextTitle.trim();
      if (!normalizedTitle) {
        return false;
      }

      let renamed = false;

      const nextProjects = projects.map((project) => {
        if (project.id !== projectId) {
          return project;
        }

        const nextConversations = project.conversations.map((conversation) => {
          if (conversation.id !== chatId) {
            return conversation;
          }

          renamed = true;
          return {
            ...conversation,
            title: normalizedTitle,
            lastMessageAgo: 'just now',
          };
        });

        return {
          ...project,
          updatedAgo: renamed ? 'just now' : project.updatedAgo,
          memoryLastUpdated: renamed ? 'just now' : project.memoryLastUpdated,
          conversations: nextConversations,
        };
      });

      if (!renamed) {
        return false;
      }

      applyProjectsUpdate(nextProjects);
      return true;
    },
    [applyProjectsUpdate, projects],
  );

  const deleteProjectConversation = useCallback(
    (projectId: string, chatId: string) => {
      let deleted = false;

      const nextProjects = projects.map((project) => {
        if (project.id !== projectId) {
          return project;
        }

        const nextConversations = project.conversations.filter((conversation) => conversation.id !== chatId);
        if (nextConversations.length === project.conversations.length) {
          return project;
        }

        deleted = true;
        return {
          ...project,
          updatedAgo: 'just now',
          memoryLastUpdated: 'just now',
          conversations: nextConversations,
        };
      });

      if (!deleted) {
        return false;
      }

      applyProjectsUpdate(nextProjects);
      return true;
    },
    [applyProjectsUpdate, projects],
  );

  const moveProjectConversation = useCallback(
    (fromProjectId: string, chatId: string, toProjectId: string) => {
      if (fromProjectId === toProjectId) {
        return false;
      }

      const sourceProject = projects.find((project) => project.id === fromProjectId);
      const targetProject = projects.find((project) => project.id === toProjectId);
      const sourceConversation = sourceProject?.conversations.find((conversation) => conversation.id === chatId);

      if (!sourceProject || !targetProject || !sourceConversation) {
        return false;
      }

      let moved = false;

      const nextProjects = projects.map((project) => {
        if (project.id === fromProjectId) {
          const nextConversations = project.conversations.filter((conversation) => conversation.id !== chatId);
          return {
            ...project,
            updatedAgo: 'just now',
            memoryLastUpdated: 'just now',
            conversations: nextConversations,
          };
        }

        if (project.id === toProjectId) {
          const movedConversationId = project.conversations.some((conversation) => conversation.id === sourceConversation.id)
            ? buildConversationId(sourceConversation.title, project.conversations)
            : sourceConversation.id;

          moved = true;
          return {
            ...project,
            updatedAgo: 'just now',
            memoryLastUpdated: 'just now',
            conversations: [
              {
                ...sourceConversation,
                id: movedConversationId,
                lastMessageAgo: 'just now',
              },
              ...project.conversations,
            ],
          };
        }

        return project;
      });

      if (!moved) {
        return false;
      }

      applyProjectsUpdate(nextProjects);
      return true;
    },
    [applyProjectsUpdate, projects],
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      const existingProject = projects.find((project) => project.id === projectId);
      if (!existingProject) {
        return false;
      }

      const removedConversationTitles = existingProject.conversations
        .map((conversation) => conversation.title.trim())
        .filter((title) => title.length > 0);

      const nextProjects = projects.filter((project) => project.id !== projectId);
      applyProjectsUpdate(nextProjects);

      // Remove project chat traces from recents metadata and legacy title-only entries.
      removeRecentChatsByProjectId(userId, projectId);
      removeRecentChatsByTitles(userId, removedConversationTitles);

      return true;
    },
    [applyProjectsUpdate, projects, userId],
  );

  const projectOptions = useMemo(
    () => projects.map((project) => ({ id: project.id, title: project.name, owner: project.owner })),
    [projects],
  );

  return {
    projects,
    isHydrated,
    projectOptions,
    createProject,
    addProjectConversation,
    createRealtimeProjectConversation,
    appendToConversation,
    appendToConversationRealtime,
    renameProjectConversation,
    deleteProjectConversation,
    moveProjectConversation,
    deleteProject,
  };
}
