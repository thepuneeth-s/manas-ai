'use client';

import { Check, MoreHorizontal, MoveRight, Pencil, Share2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

type ProjectOption = {
  id: string;
  title: string;
};

type ChatActionsMenuProps = {
  chatTitle: string;
  shareUrl: string;
  projectOptions: ProjectOption[];
  preferredSide?: 'auto' | 'left' | 'right';
  triggerOnHover?: boolean;
  onRename: (nextTitle: string) => boolean;
  onDelete: () => void;
  onMoveToProject: (projectId: string) => boolean;
};

export function ChatActionsMenu({
  chatTitle,
  shareUrl,
  projectOptions,
  preferredSide = 'auto',
  triggerOnHover = false,
  onRename,
  onDelete,
  onMoveToProject,
}: ChatActionsMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [renameMode, setRenameMode] = useState(false);
  const [renameDraft, setRenameDraft] = useState(chatTitle);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [isMounted, setIsMounted] = useState(false);

  const menuWidth = 224;
  const menuHeight = 290;
  const viewportPadding = 12;

  const updateMenuPosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) {
      return;
    }

    const rect = button.getBoundingClientRect();

    const canOpenRight = rect.right + 8 + menuWidth <= window.innerWidth - viewportPadding;
    const canOpenLeft = rect.left - 8 - menuWidth >= viewportPadding;

    let rawLeft = rect.right + 8;
    if (preferredSide === 'left' && canOpenLeft) {
      rawLeft = rect.left - menuWidth - 8;
    } else if (preferredSide === 'right' && canOpenRight) {
      rawLeft = rect.right + 8;
    } else if (preferredSide === 'auto') {
      rawLeft = canOpenRight || !canOpenLeft ? rect.right + 8 : rect.left - menuWidth - 8;
    }

    const maxLeft = window.innerWidth - menuWidth - viewportPadding;
    const nextLeft = Math.max(viewportPadding, Math.min(rawLeft, maxLeft));

    const preferredTop = rect.top - 8;
    const maxTop = window.innerHeight - menuHeight - viewportPadding;
    const nextTop = Math.max(viewportPadding, Math.min(preferredTop, maxTop));

    setMenuPosition({ left: nextLeft, top: nextTop });
  }, [preferredSide]);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      setRenameMode(false);
      setRenameDraft(chatTitle);
    }
  }, [chatTitle, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };

    const handleViewportReposition = () => {
      updateMenuPosition();
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleViewportReposition);
    window.addEventListener('scroll', handleViewportReposition, true);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleViewportReposition);
      window.removeEventListener('scroll', handleViewportReposition, true);
    };
  }, [open, updateMenuPosition]);

  const selectedProjectTitle = useMemo(
    () => projectOptions.find((project) => project.id === selectedProjectId)?.title || '',
    [projectOptions, selectedProjectId],
  );

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('Copy this conversation link', shareUrl);
    }
  };

  const handleDelete = () => {
    const confirmed = window.confirm(`Delete conversation \"${chatTitle}\"?`);
    if (!confirmed) {
      return;
    }

    onDelete();
    setOpen(false);
  };

  const handleRenameSave = () => {
    const nextTitle = renameDraft.trim();
    if (!nextTitle) {
      return;
    }

    const confirmed = window.confirm(`Rename conversation to \"${nextTitle}\"?`);
    if (!confirmed) {
      return;
    }

    const renamed = onRename(nextTitle);
    if (renamed) {
      setRenameMode(false);
      setOpen(false);
    }
  };

  const handleMove = () => {
    if (!selectedProjectId) {
      return;
    }

    const confirmed = window.confirm(`Move this conversation to \"${selectedProjectTitle}\"?`);
    if (!confirmed) {
      return;
    }

    const moved = onMoveToProject(selectedProjectId);
    if (moved) {
      setOpen(false);
      setSelectedProjectId('');
    }
  };

  return (
    <div ref={rootRef} className={cn('relative', open ? 'z-50' : '')}>
      <button
        ref={buttonRef}
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();

          setOpen((prev) => {
            const next = !prev;
            if (next) {
              updateMenuPosition();
            }
            return next;
          });
        }}
        className={cn(
          'inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#141823] text-white/60 transition hover:bg-[#1a2130] hover:text-white',
          open
            ? 'opacity-100'
            : triggerOnHover
              ? 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100'
              : 'opacity-100',
        )}
        aria-label={`Conversation actions for ${chatTitle}`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open && isMounted
        ? createPortal(
          <div
            ref={menuRef}
            className="fixed z-[9999] w-56 rounded-xl border border-white/10 bg-[#0f121a]/98 p-2 shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            style={{ left: menuPosition.left, top: menuPosition.top }}
          >
          {renameMode ? (
            <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-2">
              <label className="block text-[11px] uppercase tracking-[0.1em] text-white/50">Chat title</label>
              <input
                autoFocus
                value={renameDraft}
                onChange={(event) => setRenameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    handleRenameSave();
                  }

                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    setRenameMode(false);
                    setRenameDraft(chatTitle);
                  }
                }}
                className="w-full rounded-lg border border-white/12 bg-[#171c28] px-2 py-1.5 text-xs text-white/90 outline-none transition focus:border-cyan-300/35"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    handleRenameSave();
                  }}
                  disabled={!renameDraft.trim()}
                  className="flex-1 rounded-md border border-cyan-300/30 bg-cyan-400/10 px-2 py-1 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-400/16 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setRenameMode(false);
                    setRenameDraft(chatTitle);
                  }}
                  className="flex-1 rounded-md border border-white/15 px-2 py-1 text-xs text-white/70 transition hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setRenameMode(true);
                  setRenameDraft(chatTitle);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.06]"
              >
                <Pencil className="h-4 w-4 text-cyan-300" />
                <span>Edit title</span>
              </button>

              <button
                type="button"
                onClick={async (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  await handleShare();
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.06]"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Share2 className="h-4 w-4 text-cyan-300" />}
                <span>{copied ? 'Link copied' : 'Share conversation'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              handleDelete();
            }}
            className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-rose-200 transition hover:bg-rose-400/10"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete conversation</span>
          </button>

          <div className="my-2 h-px bg-white/10" />

          <p className="px-1.5 pb-1 text-[11px] uppercase tracking-[0.1em] text-white/45">Move To Project</p>
          {projectOptions.length === 0 ? (
            <p className="px-1.5 py-1 text-xs text-white/45">No projects available.</p>
          ) : (
            <>
              <select
                value={selectedProjectId}
                onChange={(event) => setSelectedProjectId(event.target.value)}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                className="w-full rounded-lg border border-white/10 bg-[#171c28] px-2 py-1.5 text-xs text-white/85 outline-none transition focus:border-cyan-300/35"
              >
                <option value="">Select project</option>
                {projectOptions.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  handleMove();
                }}
                disabled={!selectedProjectId}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-300/30 bg-cyan-400/10 px-2 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-400/18 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <MoveRight className="h-3.5 w-3.5" />
                Move conversation
              </button>
            </>
          )}
          </div>,
          document.body,
        )
        : null}
    </div>
  );
}
