'use client';

import { ArrowLeft, Bell, CalendarClock, CheckCircle2, Loader2, Lock, Paperclip, Plus, SendHorizontal, Sparkles, Target, Trash2, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ChatActionsMenu } from '@/components/chat/ChatActionsMenu';
import { ComposerPlusMenu, type ResponseFeature, type StyleOption } from '@/components/chat/ComposerPlusMenu';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { VoiceWaveIcon } from '@/components/shared/VoiceWaveIcon';
import { useProjects } from '@/hooks/useProjects';
import { useReminders } from '@/hooks/useReminders';
import { upsertRecentChatEntry } from '@/lib/chatHistory';
import { useUserStore } from '@/store/userStore';

const ModelSelector = dynamic(
  () => import('@/components/chat/ModelSelector').then((mod) => mod.ModelSelector),
  { ssr: false }
);

const statusClassMap = {
  active: 'border-emerald-300/35 bg-emerald-400/10 text-emerald-100',
  'at-risk': 'border-amber-300/35 bg-amber-400/10 text-amber-100',
  completed: 'border-cyan-300/35 bg-cyan-400/10 text-cyan-100',
} as const;

const statusLabelMap = {
  active: 'Active',
  'at-risk': 'At Risk',
  completed: 'Completed',
} as const;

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

export default function ProjectWorkspacePage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = typeof params?.projectId === 'string' ? params.projectId : '';
  const userId = useUserStore((state) => state.userId);
  const {
    projects,
    isHydrated,
    createProject,
    createRealtimeProjectConversation,
    renameProjectConversation,
    deleteProjectConversation,
    moveProjectConversation,
    projectOptions,
    deleteProject,
  } = useProjects();
  const project = useMemo(() => projects.find((projectItem) => projectItem.id === projectId), [projectId, projects]);
  const { addReminder, reminders } = useReminders();
  const [addedReminderIds, setAddedReminderIds] = useState<Record<string, boolean>>({});
  const [promptDraft, setPromptDraft] = useState('');
  const [isCreatingConversation, setIsCreatingConversation] = useState(false);
  const [conversationError, setConversationError] = useState('');
  const [origin, setOrigin] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [responseFeature, setResponseFeature] = useState<ResponseFeature | null>(null);
  const [responseStyle, setResponseStyle] = useState<StyleOption>('normal');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const starterProjects = projectOptions.slice(0, 6);
  const selectedProject = selectedProjectId
    ? projectOptions.find((projectOption) => projectOption.id === selectedProjectId) ?? null
    : null;
  const extraProject = selectedProject && selectedProject.id !== projectId ? selectedProject : null;
  const hasPromptText = promptDraft.trim().length > 0;
  const moveTargetProjectOptions = useMemo(
    () => projectOptions.filter((projectOption) => projectOption.id !== projectId),
    [projectId, projectOptions],
  );

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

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

    if (extraProject) {
      instructions.push(`Additional project context: ${extraProject.title}. Prioritize this context.`);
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

  const projectReminderCount = useMemo(() => {
    if (!project) {
      return 0;
    }

    return reminders.filter((reminder) => reminder.topicTags.includes(project.id)).length;
  }, [project, reminders]);

  const addProjectReminder = (suggestionId: string, title: string, description: string, hoursAhead: number, priority: 'low' | 'medium' | 'high') => {
    if (!project) {
      return;
    }

    addReminder({
      title,
      description,
      dueAt: new Date(Date.now() + hoursAhead * 60 * 60 * 1000).toISOString(),
      priority,
      repeat: 'none',
      source: 'ai-scheduled',
      topicTags: [project.id, 'project', ...project.tags.slice(0, 2).map((tag) => tag.toLowerCase())],
      notificationChannels: ['in-app', 'push'],
      minutesBefore: 15,
      smartSchedule: true,
      conversationSnippet: `Project reminder from ${project.name}`,
    });

    setAddedReminderIds((prev) => ({ ...prev, [suggestionId]: true }));
  };

  const handleCreateConversation = async () => {
    if (!project || !promptDraft.trim() || isCreatingConversation) {
      return;
    }

    setConversationError('');
    setIsCreatingConversation(true);

    try {
      const requestMessage = buildComposerRequestMessage(promptDraft);
      const newConversation = await createRealtimeProjectConversation(project.id, promptDraft, {
        userId,
        requestMessage,
        webSearchEnabled,
      });
      if (!newConversation) {
        setConversationError('Unable to start this project conversation right now. Please try again.');
        return;
      }

      upsertRecentChatEntry(userId, {
        title: newConversation.title,
        source: 'project',
        projectId: project.id,
        chatId: newConversation.id,
      });
      setPromptDraft('');
      clearAttachments();
    } catch {
      setConversationError('Unable to start this project conversation right now. Please try again.');
    } finally {
      setIsCreatingConversation(false);
    }
  };

  const handleDeleteProject = () => {
    if (!project) {
      return;
    }

    const confirmed = window.confirm(`Delete project \"${project.name}\"? This action cannot be undone.`);
    if (!confirmed) {
      return;
    }

    const removed = deleteProject(project.id);
    if (removed) {
      router.push('/projects');
    }
  };

  if (!isHydrated) {
    return (
      <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
        <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
          <ChatSidebar activeSection="projects" />
          <main className="flex flex-1 items-center justify-center px-4 pb-6 pt-16 sm:px-8 sm:py-6 lg:px-12">
            <div className="rounded-2xl border border-white/10 bg-[#0e1118]/95 px-6 py-5 text-center text-sm text-white/70">
              Loading project...
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
        <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
          <ChatSidebar activeSection="projects" />
          <main className="flex flex-1 items-center justify-center px-4 pb-6 pt-16 sm:px-8 sm:py-6 lg:px-12">
            <div className="rounded-2xl border border-white/10 bg-[#0e1118]/95 px-6 py-5 text-center">
              <p className="text-lg font-semibold">Project not found</p>
              <Link href="/projects" className="mt-3 inline-flex items-center gap-2 text-sm text-cyan-200 hover:text-cyan-100">
                <ArrowLeft className="h-4 w-4" />
                Back to projects
              </Link>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="projects" />

        <main className="flex flex-1 px-4 pb-6 pt-16 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto grid w-full max-w-6xl gap-6 xl:grid-cols-[minmax(0,2fr)_260px]">
            <div className="space-y-4">
              <Link href="/projects" className="inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/12 bg-white/[0.02] px-2.5 py-1.5 text-sm text-white/70 transition hover:border-white/20 hover:bg-white/[0.05] hover:text-white/90">
                <ArrowLeft className="h-4 w-4" />
                All projects
              </Link>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="truncate text-3xl font-semibold text-white/95">{project.name}</h1>
                  <p className="mt-1 truncate text-base text-white/55">{project.subtitle}</p>
                </div>
                <div className="flex items-center gap-2 text-white/55">
                  <button
                    type="button"
                    onClick={handleDeleteProject}
                    className="rounded-lg border border-rose-300/20 bg-rose-400/10 p-1.5 text-rose-200/90 transition hover:bg-rose-400/18"
                    aria-label="Delete project"
                    title="Delete project"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-[20px] border border-white/10 bg-[#121419]/90 shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.35),0_0_0_0.5px_rgba(255,255,255,0.08)] transition-all duration-200 hover:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.4),0_0_0_0.5px_rgba(255,255,255,0.16)] focus-within:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.5),0_0_0_0.5px_rgba(255,255,255,0.2)]">
                <div className="m-3.5 flex flex-col gap-3">
                  <div className="relative">
                    <textarea
                      aria-label="Write your prompt to Manas"
                      rows={2}
                      value={promptDraft}
                      onChange={(event) => setPromptDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault();
                          void handleCreateConversation();
                        }
                      }}
                      placeholder="How can I help you today?"
                      className="w-full resize-none bg-transparent pl-[6px] pt-[6px] text-base text-white/90 placeholder:text-white/35 outline-none min-h-[3rem] max-h-96"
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

                    {hasPromptText ? (
                      <button
                        type="button"
                        onClick={() => {
                          void handleCreateConversation();
                        }}
                        disabled={isCreatingConversation}
                        className="inline-flex h-8 items-center justify-center rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 text-cyan-100 transition hover:bg-cyan-400/20"
                        aria-label="Send message"
                      >
                        {isCreatingConversation ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="voice-btn inline-flex h-8 items-center justify-center rounded-lg px-1.5 text-white/75 transition hover:bg-white/10 hover:text-white"
                        aria-label="Use voice mode"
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

                  {extraProject || responseFeature || responseStyle !== 'normal' || !webSearchEnabled ? (
                    <div className="mt-1 flex flex-wrap justify-end gap-2">
                      {extraProject ? (
                        <span className="rounded-full border border-cyan-300/35 bg-cyan-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-100/85">
                          Project: {extraProject.title}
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

                  {conversationError ? <p className="text-xs text-rose-300">{conversationError}</p> : null}
                </div>
              </div>

              <div className="space-y-1 border-t border-white/10 pt-2">
                {project.conversations.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-5 text-center text-sm text-white/45">
                    Start a chat to keep conversations organized and re-use project knowledge.
                  </div>
                ) : (
                  project.conversations.map((conversation) => (
                    <div key={conversation.id} className="group relative rounded-xl border border-transparent transition hover:border-white/10 hover:bg-white/[0.03]">
                      <Link
                        href={`/projects/${project.id}/chat/${conversation.id}`}
                        className="block px-3 py-3 pr-12"
                      >
                        <p className="text-lg font-medium text-white/95">{conversation.title}</p>
                        <p className="mt-1 line-clamp-1 text-sm text-white/55">{conversation.lastMessage}</p>
                        <p className="mt-1 text-xs text-white/40">Last message {conversation.lastMessageAgo}</p>
                      </Link>

                      <div className="absolute right-2 top-1/2 -translate-y-1/2">
                        <ChatActionsMenu
                          chatTitle={conversation.title}
                          shareUrl={origin ? `${origin}/projects/${project.id}/chat/${conversation.id}` : `/projects/${project.id}/chat/${conversation.id}`}
                          projectOptions={moveTargetProjectOptions}
                          triggerOnHover
                          onRename={(nextTitle) => renameProjectConversation(project.id, conversation.id, nextTitle)}
                          onDelete={() => {
                            deleteProjectConversation(project.id, conversation.id);
                          }}
                          onMoveToProject={(targetProjectId) => moveProjectConversation(project.id, conversation.id, targetProjectId)}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <section className="rounded-2xl border border-white/10 bg-[#0f121a]/92 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-white/95">Project Features</h2>
                  <span className="rounded-full border border-white/15 bg-white/[0.03] px-2 py-0.5 text-[11px] text-white/60">
                    {project.owner}
                  </span>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <article className="rounded-xl border border-white/10 bg-[#131826] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white/90">Project Status</h3>
                      <span className={['rounded-full border px-2 py-0.5 text-[11px] font-semibold', statusClassMap[project.status]].join(' ')}>
                        {statusLabelMap[project.status]}
                      </span>
                    </div>
                    <div className="mb-1 flex items-center justify-between text-xs text-white/60">
                      <span>Progress</span>
                      <span>{project.progress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400" style={{ width: `${project.progress}%` }} />
                    </div>
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-white/55"><CalendarClock className="h-3.5 w-3.5 text-cyan-300" /> Due {project.dueDate}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {project.tags.map((tag) => (
                        <span key={tag} className="rounded-full border border-white/15 bg-white/[0.03] px-2 py-0.5 text-[11px] text-white/60">
                          #{tag.toLowerCase()}
                        </span>
                      ))}
                    </div>
                  </article>

                  <article className="rounded-xl border border-white/10 bg-[#131826] p-3">
                    <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-white/90"><Target className="h-4 w-4 text-cyan-300" /> AI Project Notes</h3>
                    <ul className="space-y-1.5">
                      {project.aiNotes.map((note) => (
                        <li key={note} className="text-xs text-white/65">{note}</li>
                      ))}
                    </ul>
                  </article>
                </div>

                <article className="mt-3 rounded-xl border border-cyan-300/20 bg-cyan-400/8 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-cyan-100"><Sparkles className="h-4 w-4" /> Project Reminders</h3>
                    <span className="rounded-full border border-cyan-300/35 px-2 py-0.5 text-[11px] text-cyan-100">
                      {projectReminderCount} created
                    </span>
                  </div>

                  <div className="space-y-2">
                    {project.reminderSuggestions.map((suggestion) => (
                      <div key={suggestion.id} className="rounded-lg border border-white/10 bg-[#172239]/85 px-2.5 py-2">
                        <p className="text-sm font-medium text-white/90">{suggestion.title}</p>
                        <p className="mt-0.5 text-xs text-white/60">{suggestion.description}</p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-cyan-200/85">In ~{suggestion.hoursAhead}h</span>
                          <button
                            type="button"
                            onClick={() => addProjectReminder(suggestion.id, suggestion.title, suggestion.description, suggestion.hoursAhead, suggestion.priority)}
                            disabled={Boolean(addedReminderIds[suggestion.id])}
                            className="inline-flex items-center gap-1 rounded-md border border-cyan-300/35 bg-cyan-400/12 px-2 py-1 text-[11px] font-semibold text-cyan-100 transition hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-55"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {addedReminderIds[suggestion.id] ? 'Added' : 'Add Reminder'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <Link href="/reminders" className="mt-3 inline-flex items-center gap-1.5 text-xs text-cyan-100/90 transition hover:text-cyan-100">
                    <Bell className="h-3.5 w-3.5" />
                    Open full reminders center
                  </Link>
                </article>
              </section>
            </div>

            <aside className="space-y-2">
              <section className="rounded-2xl border border-white/10 bg-[#0f121a]/92 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white/90">Memory</h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.03] px-2 py-0.5 text-[11px] text-white/60">
                    <Lock className="h-3 w-3" />
                    Only you
                  </span>
                </div>
                <p className="text-sm text-white/55">{project.memorySummary}</p>
                <p className="mt-2 text-xs text-white/40">Last updated {project.memoryLastUpdated}</p>
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#0f121a]/92 p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white/90">Instructions</h2>
                  <Plus className="h-4 w-4 text-white/45" />
                </div>
                <p className="text-sm text-white/55">{project.instructions}</p>
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#0f121a]/92 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white/90">Files</h2>
                  <Plus className="h-4 w-4 text-white/45" />
                </div>
                <div className="space-y-1.5">
                  {project.files.map((file) => (
                    <div key={file} className="rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5 text-xs text-white/55">
                      {file}
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          </section>
        </main>
      </div>
    </div>
  );
}
