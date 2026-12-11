'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronRight,
  Feather,
  Folder,
  Globe,
  Paperclip,
  Plus,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type SubmenuKey = 'project' | 'style';
export type StyleOption = 'normal' | 'learning' | 'concise' | 'explanatory' | 'formal';
export type ResponseFeature = 'guided-learning' | 'deep-research';

export type ProjectItem = {
  id: string;
  title: string;
  owner?: string;
};

type ComposerPlusMenuProps = {
  projects?: ProjectItem[];
  webSearchEnabled?: boolean;
  responseFeature?: ResponseFeature | null;
  style?: StyleOption;
  selectedProjectId?: string | null;
  onAddFiles?: () => void;
  onToggleWebSearch?: (next: boolean) => void;
  onResponseFeatureChange?: (feature: ResponseFeature | null) => void;
  onStyleChange?: (style: StyleOption) => void;
  onSelectProject?: (projectId: string | null) => void;
  onCreateProject?: () => void;
};

function DeepResearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="8.2" cy="8.2" r="5.1" stroke="currentColor" strokeWidth="1.8" />
      <path d="M11.9 11.9L16.3 16.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M3.3 8.2C3.3 5.44 5.47 3.19 8.2 3.08" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.45 1.8L8.45 3.1L7.1 5.05" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="8.2" cy="8.2" r="1.25" fill="currentColor" />
    </svg>
  );
}

const STYLE_OPTIONS: Array<{ key: StyleOption; label: string }> = [
  { key: 'normal', label: 'Normal' },
  { key: 'learning', label: 'Learning' },
  { key: 'concise', label: 'Concise' },
  { key: 'explanatory', label: 'Explanatory' },
  { key: 'formal', label: 'Formal' },
];

const EMPTY_PROJECTS: ProjectItem[] = [];
export function ComposerPlusMenu(props: ComposerPlusMenuProps) {
  const {
    projects,
    webSearchEnabled: webSearchEnabledProp,
    responseFeature: responseFeatureProp,
    style: styleProp,
    selectedProjectId,
    onAddFiles,
    onToggleWebSearch,
    onResponseFeatureChange,
    onStyleChange,
    onSelectProject,
    onCreateProject,
  } = props;
  const resolvedProjects = projects ?? EMPTY_PROJECTS;
  const [open, setOpen] = useState(false);
  const [isBelow765, setIsBelow765] = useState(false);
  const [isBelow478, setIsBelow478] = useState(false);
  const [openUpwards, setOpenUpwards] = useState(false);
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuKey | null>(null);
  const [localWebSearchEnabled, setLocalWebSearchEnabled] = useState(true);
  const [localResponseFeature, setLocalResponseFeature] = useState<ResponseFeature | null>(null);
  const [localStyle, setLocalStyle] = useState<StyleOption>('normal');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const webSearchEnabled = webSearchEnabledProp ?? localWebSearchEnabled;
  const responseFeature = responseFeatureProp ?? localResponseFeature;
  const style = styleProp ?? localStyle;

  useEffect(() => {
    const below765 = window.matchMedia('(max-width: 765px)');
    const below478 = window.matchMedia('(max-width: 478px)');

    const sync = () => {
      setIsBelow765(below765.matches);
      setIsBelow478(below478.matches);
    };

    sync();
    below765.addEventListener('change', sync);
    below478.addEventListener('change', sync);

    return () => {
      below765.removeEventListener('change', sync);
      below478.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setActiveSubmenu(null);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setActiveSubmenu(null);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const toggleMenu = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next && triggerRef.current) {
        const rect = triggerRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        // Main menu plus comfortable extra room for nested panels.
        setOpenUpwards(spaceBelow < 360);
      }
      if (!next) {
        setActiveSubmenu(null);
      }
      return next;
    });
  };

  const toggleResponseFeature = (feature: ResponseFeature) => {
    const next = responseFeature === feature ? null : feature;
    if (onResponseFeatureChange) {
      onResponseFeatureChange(next);
      return;
    }
    setLocalResponseFeature(next);
  };

  const handleWebSearchToggle = () => {
    const next = !webSearchEnabled;
    if (onToggleWebSearch) {
      onToggleWebSearch(next);
      return;
    }
    setLocalWebSearchEnabled(next);
  };

  const handleStyleChange = (next: StyleOption) => {
    if (onStyleChange) {
      onStyleChange(next);
      return;
    }
    setLocalStyle(next);
  };

  const handleSelectProject = (projectId: string) => {
    if (onSelectProject) {
      onSelectProject(selectedProjectId === projectId ? null : projectId);
    }
  };

  const iconSizeClass = isBelow478 ? 'h-3 w-3' : isBelow765 ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const checkIconSizeClass = isBelow478 ? 'h-3 w-3' : isBelow765 ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const menuRowBase = cn(
    'flex w-full items-center text-left leading-none transition-colors duration-150',
    isBelow478
      ? 'gap-1.5 rounded-md px-1.5 py-1 text-[0.76rem]'
      : isBelow765
        ? 'gap-1.5 rounded-md px-1.5 py-1.5 text-[0.82rem]'
        : 'gap-2 rounded-lg px-2 py-1.5 text-[0.9rem]'
  );
  const flyoutScaleClass = isBelow478 ? 'gap-0.5 scale-[0.84] origin-top-left' : isBelow765 ? 'gap-0.5 scale-[0.92] origin-top-left' : 'gap-1';
  const mainMenuSizeClass = activeSubmenu
    ? isBelow478
      ? 'w-[min(45vw,12rem)] p-0.5 rounded-[0.9rem]'
      : isBelow765
        ? 'w-[min(46vw,13.6rem)] p-1 rounded-[0.95rem]'
        : 'w-[min(46vw,15rem)]'
    : isBelow478
      ? 'w-[min(94vw,13rem)] p-0.5 rounded-[0.9rem]'
      : isBelow765
        ? 'w-[min(88vw,14.5rem)] p-1 rounded-[0.95rem]'
        : 'w-[min(84vw,15.5rem)]';
  const subMenuSizeClass = isBelow478
    ? 'w-[min(45vw,12rem)] p-0.5 max-h-[48vh] rounded-[0.9rem]'
    : isBelow765
      ? 'w-[min(46vw,13.6rem)] p-1 max-h-[50vh] rounded-[0.95rem]'
      : 'w-[min(46vw,15rem)]';

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleMenu}
        aria-label="Add files and more"
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          'ml-[2px] inline-flex items-center justify-center border border-white/10 text-white/90 transition',
          isBelow478 ? 'h-7 w-7 rounded-[0.68rem]' : isBelow765 ? 'h-8 w-8 rounded-[0.72rem]' : 'h-9 w-9 rounded-[0.8rem]',
          open ? 'bg-black/90' : 'bg-black/72 hover:bg-black/86'
        )}
      >
        <Plus className={isBelow478 ? 'h-3.5 w-3.5' : isBelow765 ? 'h-4 w-4' : 'h-5 w-5'} />
      </button>

      {open ? (
        <div
          className={cn(
            'absolute left-0 z-40 flex items-start',
            flyoutScaleClass,
            openUpwards ? 'bottom-[calc(100%+0.45rem)]' : 'top-[calc(100%+0.45rem)]'
          )}
        >
          <div
            className={cn(
              'rounded-[1.05rem] border border-white/15 bg-[linear-gradient(180deg,rgba(44,46,49,0.96),rgba(34,36,39,0.96))] p-1.5 shadow-[0_16px_34px_rgba(0,0,0,0.46)] backdrop-blur-xl',
              mainMenuSizeClass
            )}
          >
            <div className="space-y-0.5" role="menu" aria-label="Composer actions">
              <button
                type="button"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => onAddFiles?.()}
                className={cn(menuRowBase, 'text-white/92 hover:bg-white/[0.075]')}
              >
                <Paperclip className={cn(iconSizeClass, 'shrink-0 text-white/88')} />
                <span>Add files or photos</span>
              </button>

              <button
                type="button"
                onMouseEnter={() => setActiveSubmenu('project')}
                onClick={() => setActiveSubmenu((prev) => (prev === 'project' ? null : 'project'))}
                className={cn(menuRowBase, 'text-white/92', activeSubmenu === 'project' ? 'bg-white/[0.08]' : 'hover:bg-white/[0.075]')}
              >
                <Folder className={cn(iconSizeClass, 'shrink-0 text-white/88')} />
                <span className="flex-1">Add to project</span>
                <ChevronRight className={cn(iconSizeClass, 'shrink-0 text-white/55')} />
              </button>
            </div>

            <div className="my-1.5 h-px bg-white/10" />

            <div className="space-y-0.5">
              <button
                type="button"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => toggleResponseFeature('guided-learning')}
                className={cn(
                  menuRowBase,
                  responseFeature === 'guided-learning' ? 'text-[#2998ff] bg-white/[0.08]' : 'text-white/92 hover:bg-white/[0.075]'
                )}
              >
                <BookOpen className={cn(iconSizeClass, 'shrink-0', responseFeature === 'guided-learning' ? 'text-[#2998ff]' : 'text-white/88')} />
                <span className="flex-1">Guided Learning</span>
                <Check className={cn(checkIconSizeClass, 'shrink-0 text-[#2998ff] transition-opacity', responseFeature === 'guided-learning' ? 'opacity-100' : 'opacity-0')} />
              </button>

              <button
                type="button"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => toggleResponseFeature('deep-research')}
                className={cn(
                  menuRowBase,
                  responseFeature === 'deep-research' ? 'text-[#2998ff] bg-white/[0.08]' : 'text-white/92 hover:bg-white/[0.075]'
                )}
              >
                <span className={cn('shrink-0', responseFeature === 'deep-research' ? 'text-[#2998ff]' : 'text-white/88')}>
                  <DeepResearchIcon />
                </span>
                <span className="flex-1">Deep Research</span>
                <Check className={cn(checkIconSizeClass, 'shrink-0 text-[#2998ff] transition-opacity', responseFeature === 'deep-research' ? 'opacity-100' : 'opacity-0')} />
              </button>

            </div>

            <div className="my-1.5 h-px bg-white/10" />

            <div className="space-y-0.5">
              <button
                type="button"
                onClick={handleWebSearchToggle}
                onMouseEnter={() => setActiveSubmenu(null)}
                className={cn(menuRowBase, webSearchEnabled ? 'text-[#2998ff]' : 'text-white/92 hover:bg-white/[0.075]')}
              >
                <Globe className={cn(iconSizeClass, 'shrink-0', webSearchEnabled ? 'text-[#2998ff]' : 'text-white/88')} />
                <span className="flex-1">Web search</span>
                <Check className={cn(checkIconSizeClass, 'shrink-0 text-[#2998ff] transition-opacity', webSearchEnabled ? 'opacity-100' : 'opacity-0')} />
              </button>

              <button
                type="button"
                onMouseEnter={() => setActiveSubmenu('style')}
                onClick={() => setActiveSubmenu((prev) => (prev === 'style' ? null : 'style'))}
                className={cn(menuRowBase, 'text-white/92', activeSubmenu === 'style' ? 'bg-white/[0.08]' : 'hover:bg-white/[0.075]')}
              >
                <Feather className={cn(iconSizeClass, 'shrink-0 text-white/88')} />
                <span className="flex-1">Use style</span>
                <ChevronRight className={cn(iconSizeClass, 'shrink-0 text-white/55')} />
              </button>
            </div>
          </div>

          {activeSubmenu ? (
            <div
              className={cn(
                'max-h-[56vh] overflow-y-auto rounded-[1rem] border border-white/15 bg-[linear-gradient(180deg,rgba(44,46,49,0.97),rgba(34,36,39,0.97))] p-1.5 shadow-[0_16px_34px_rgba(0,0,0,0.46)] backdrop-blur-xl',
                subMenuSizeClass
              )}
            >
              {activeSubmenu === 'project' ? (
                <div className="space-y-0.5">
                  {resolvedProjects.length ? (
                    resolvedProjects.map((project) => (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() => handleSelectProject(project.id)}
                        className={cn(
                          'flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition',
                          selectedProjectId === project.id ? 'bg-white/[0.08]' : 'hover:bg-white/[0.08]'
                        )}
                      >
                        <Folder className="mt-0.5 h-4 w-4 shrink-0 text-white/85" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.9rem] leading-none text-white/92">{project.title}</span>
                          {project.owner ? <span className="mt-1 block text-[0.74rem] leading-none text-white/50">{project.owner}</span> : null}
                        </span>
                        <Check className={cn('mt-0.5 h-4 w-4 shrink-0 text-[#2a9dff] transition-opacity', selectedProjectId === project.id ? 'opacity-100' : 'opacity-0')} />
                      </button>
                    ))
                  ) : (
                    <div className="rounded-lg px-2 py-2.5 text-[0.78rem] text-white/55">Projects will appear from realtime data.</div>
                  )}

                  <div className="my-1.5 h-px bg-white/10" />

                  <button
                    type="button"
                    onClick={() => onCreateProject?.()}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.9rem] leading-none text-white/92 transition hover:bg-white/[0.08]"
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>Start a new project</span>
                  </button>
                </div>
              ) : null}

              {activeSubmenu === 'style' ? (
                <div className="space-y-0.5">
                  {STYLE_OPTIONS.map((option) => {
                    const isActive = option.key === style;

                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => handleStyleChange(option.key)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition',
                          isActive ? 'bg-white/[0.08]' : 'hover:bg-white/[0.08]'
                        )}
                      >
                        <Feather className={cn('h-4 w-4 shrink-0', isActive ? 'text-[#2a9dff]' : 'text-white/85')} />
                        <span className={cn('flex-1 text-[0.9rem] leading-none', isActive ? 'text-[#2a9dff]' : 'text-white/92')}>
                          {option.label}
                        </span>
                        <Check className={cn('h-4 w-4 text-[#2a9dff] transition-opacity', isActive ? 'opacity-100' : 'opacity-0')} />
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
