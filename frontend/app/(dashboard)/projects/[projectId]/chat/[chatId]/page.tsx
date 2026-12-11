'use client';

import { ArrowLeft, Loader2, Paperclip, SendHorizontal, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ComposerPlusMenu, type ResponseFeature, type StyleOption } from '@/components/chat/ComposerPlusMenu';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { VoiceWaveIcon } from '@/components/shared/VoiceWaveIcon';
import { useProjects } from '@/hooks/useProjects';
import { upsertRecentChatEntry } from '@/lib/chatHistory';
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

export default function ProjectConversationPage() {
  const params = useParams<{ projectId: string; chatId: string }>();
  const router = useRouter();
  const projectId = typeof params?.projectId === 'string' ? params.projectId : '';
  const chatId = typeof params?.chatId === 'string' ? params.chatId : '';
  const userId = useUserStore((state) => state.userId);
  const { projects, projectOptions, isHydrated, appendToConversationRealtime, createProject } = useProjects();
  const [replyDraft, setReplyDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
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
  const hasReplyText = replyDraft.trim().length > 0;

  const project = useMemo(() => projects.find((projectItem) => projectItem.id === projectId), [projectId, projects]);
  const conversation = useMemo(() => project?.conversations.find((projectConversation) => projectConversation.id === chatId), [chatId, project]);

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

  const handleSendReply = async () => {
    if (!project || !conversation || !replyDraft.trim() || isSending) {
      return;
    }

    setSendError('');
    setIsSending(true);

    try {
      const requestMessage = buildComposerRequestMessage(replyDraft);
      const updated = await appendToConversationRealtime(project.id, conversation.id, replyDraft, {
        userId,
        requestMessage,
        webSearchEnabled,
      });
      if (!updated) {
        setSendError('Unable to send this project message right now. Please try again.');
        return;
      }

      upsertRecentChatEntry(userId, {
        title: conversation.title,
        source: 'project',
        projectId: project.id,
        chatId: conversation.id,
      });
      setReplyDraft('');
      clearAttachments();
    } catch {
      setSendError('Unable to send this project message right now. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleBack = () => {
    if (!project) {
      router.push('/projects');
      return;
    }

    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }

    router.push(`/projects/${project.id}`);
  };

  if (!isHydrated) {
    return (
      <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
        <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
          <ChatSidebar activeSection="projects" />
          <main className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8 lg:px-12">
            <div className="rounded-2xl border border-white/10 bg-[#0e1118]/95 px-6 py-5 text-center text-sm text-white/70">
              Loading conversation...
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!project || !conversation) {
    return (
      <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
        <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
          <ChatSidebar activeSection="projects" />
          <main className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8 lg:px-12">
            <div className="rounded-2xl border border-white/10 bg-[#0e1118]/95 px-6 py-5 text-center">
              <p className="text-lg font-semibold">Conversation not found</p>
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
        <ChatSidebar activeSection="projects" mobileToggleOffset="below-chat-header" />

          <main className="flex flex-1 px-4 pb-6 pt-6 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-5xl flex-col gap-4">
            <header className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden pr-2">
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 text-white/65 transition hover:bg-white/[0.08] hover:text-white"
                  aria-label="Go back to project workspace"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <div className="flex min-w-0 items-center gap-2 overflow-hidden text-sm text-white/55">
                  <Link href="/projects" className="shrink-0 transition hover:text-white/85">Projects</Link>
                  <span className="shrink-0">/</span>
                  <Link href={`/projects/${project.id}`} className="truncate transition hover:text-white/85">{project.name}</Link>
                  <span className="shrink-0">/</span>
                  <span className="truncate text-white/75">{conversation.title}</span>
                </div>
              </div>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-1 sm:p-2">
              {conversation.messages.map((message) => (
                <div
                  key={message.id}
                  className={[
                    'max-w-[88%] rounded-2xl px-3 py-2.5 sm:max-w-[80%]',
                    message.role === 'user'
                      ? 'ml-auto border border-cyan-300/25 bg-cyan-400/10 text-cyan-50'
                      : 'border border-white/10 bg-[#141b28] text-white/90',
                  ].join(' ')}
                >
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
                  <p className="mt-1 text-[11px] text-white/45">{message.time}</p>
                </div>
              ))}
            </div>

            <div className="rounded-[20px] border border-white/10 bg-[#121419]/90 shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.35),0_0_0_0.5px_rgba(255,255,255,0.08)] transition-all duration-200 hover:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.4),0_0_0_0.5px_rgba(255,255,255,0.16)] focus-within:shadow-[0_0.25rem_1.25rem_rgba(0,0,0,0.5),0_0_0_0.5px_rgba(255,255,255,0.2)]">
              <div className="m-3.5 flex flex-col gap-3">
                <div className="relative">
                  <textarea
                    aria-label="Write your prompt to Manas"
                    value={replyDraft}
                    onChange={(event) => setReplyDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        void handleSendReply();
                      }
                    }}
                    placeholder="How can I help you today?"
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

                  {hasReplyText ? (
                    <button
                      disabled={isSending}
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 text-cyan-100 transition hover:bg-cyan-400/20"
                      aria-label="Send message"
                      type="button"
                      onClick={() => {
                        void handleSendReply();
                      }}
                    >
                      {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                    </button>
                  ) : (
                    <button
                      className="voice-btn inline-flex h-8 items-center justify-center rounded-lg px-1.5 text-white/75 transition hover:bg-white/10 hover:text-white"
                      aria-label="Use voice mode"
                      type="button"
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

                {sendError ? <p className="text-xs text-rose-300">{sendError}</p> : null}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
