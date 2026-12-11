'use client';

import {
  AlertCircle,
  BrainCircuit,
  Cloud,
  Filter,
  HardDrive,
  History,
  Lock,
  MessageSquareText,
  Pin,
  Search,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import { useMemory, type MemoryKind, type MemoryRecord } from '@/hooks/useMemory';
import { useMemoryStore } from '@/store/memoryStore';

type StorageKind = 'local' | 'cloud' | 'hybrid';

export default function MemoriesPage() {
  const { isIncognito } = useIncognitoMode();
  const searchTerm = useMemoryStore((state) => state.query);
  const setSearchTerm = useMemoryStore((state) => state.setQuery);
  const [activeFilter, setActiveFilter] = useState<'all' | MemoryKind>('all');
  const {
    memories,
    rememberedFacts,
    memoryTimeline,
    storageStats,
    insightsThisWeek,
    isLoading,
    error,
    searchCloudMemories,
    refresh,
  } = useMemory();
  const [semanticMemories, setSemanticMemories] = useState<MemoryRecord[] | null>(null);
  const [isSemanticSearchLoading, setIsSemanticSearchLoading] = useState(false);

  useEffect(() => {
    const query = searchTerm.trim();
    if (!query || isIncognito) {
      setSemanticMemories(null);
      setIsSemanticSearchLoading(false);
      return;
    }

    setSemanticMemories(null);
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      setIsSemanticSearchLoading(true);
      void searchCloudMemories(query, activeFilter === 'all' ? undefined : activeFilter)
        .then((results) => {
          if (!cancelled) {
            setSemanticMemories(results);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSemanticMemories([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsSemanticSearchLoading(false);
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [activeFilter, isIncognito, searchCloudMemories, searchTerm]);

  const filters: Array<{ key: 'all' | MemoryKind; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'chat', label: 'Chats' },
    { key: 'preference', label: 'Preferences' },
    { key: 'task', label: 'Tasks' },
    { key: 'profile', label: 'Profile' },
  ];

  const filteredMemories = useMemo(() => {
    const localMatches = memories.filter((memory) => {
      const matchesFilter = activeFilter === 'all' || memory.kind === activeFilter;
      const query = searchTerm.trim().toLowerCase();
      const matchesQuery =
        query.length === 0
        || memory.title.toLowerCase().includes(query)
        || memory.summary.toLowerCase().includes(query)
        || memory.source.toLowerCase().includes(query)
        || memory.tags.some((tag) => tag.toLowerCase().includes(query));

      return matchesFilter && matchesQuery;
    });

    if (!searchTerm.trim() || semanticMemories === null) {
      return localMatches;
    }

    const seen = new Set<string>();
    return [...semanticMemories, ...localMatches].filter((memory) => {
      if (activeFilter !== 'all' && memory.kind !== activeFilter) {
        return false;
      }
      if (seen.has(memory.id)) {
        return false;
      }
      seen.add(memory.id);
      return true;
    });
  }, [activeFilter, memories, searchTerm, semanticMemories]);

  const storageLabelMap: Record<StorageKind, string> = {
    local: 'Local',
    cloud: 'Cloud',
    hybrid: 'Hybrid',
  };

  const storageClassMap: Record<StorageKind, string> = {
    local: 'border-cyan-300/35 bg-cyan-400/10 text-cyan-100',
    cloud: 'border-blue-300/35 bg-blue-400/10 text-blue-100',
    hybrid: 'border-indigo-300/35 bg-indigo-400/10 text-indigo-100',
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="memories" />

        <main className="flex flex-1 px-4 pb-6 pt-20 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
            <header className="relative overflow-hidden rounded-3xl border border-cyan-300/20 bg-[radial-gradient(circle_at_84%_18%,rgba(34,211,238,0.18),transparent_40%),radial-gradient(circle_at_12%_86%,rgba(59,130,246,0.18),transparent_45%),linear-gradient(180deg,rgba(17,20,28,0.96),rgba(11,13,18,0.98))] p-6 shadow-[0_24px_80px_rgba(2,6,23,0.42)] sm:p-7">
              <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-200/85">Personal Memory Assistant</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight text-white sm:text-4xl">Memory Vault</h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-300/90 sm:text-base">
                    Explore what AI remembers, track memory history, and manage local + cloud knowledge from your chats and profile.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-100">
                  <Sparkles className="h-4 w-4" />
                  {insightsThisWeek} New Insight{insightsThisWeek === 1 ? '' : 's'} This Week
                </div>
              </div>
            </header>

            {isIncognito ? (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                Incognito mode is active. Memory indexing and cloud sync are paused, and no memory records are shown.
              </div>
            ) : null}

            <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-4 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-5">
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[230px] flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search memories by meaning or keyword..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#151a25] py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-300/35"
                      />
                    </div>
                    {isSemanticSearchLoading ? (
                      <span className="text-xs text-cyan-200/80" role="status">Searching memories...</span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-xs text-slate-300">
                      <Filter className="h-3.5 w-3.5" />
                      Filter
                    </span>
                  </div>

                  <div className="mb-4 flex flex-wrap gap-2">
                    {filters.map((filter) => {
                      const isActive = activeFilter === filter.key;
                      return (
                        <button
                          key={filter.key}
                          type="button"
                          onClick={() => setActiveFilter(filter.key)}
                          className={[
                            'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                            isActive
                              ? 'border-cyan-300/45 bg-cyan-400/15 text-cyan-100'
                              : 'border-white/12 bg-white/[0.03] text-slate-300 hover:border-cyan-300/30 hover:text-cyan-100',
                          ].join(' ')}
                        >
                          {filter.label}
                        </button>
                      );
                    })}
                  </div>

                  <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <MessageSquareText className="h-5 w-5 text-cyan-300" />
                    Memory Records
                  </h2>

                  <div className="space-y-2.5">
                    {filteredMemories.length ? (
                      filteredMemories.map((memory) => (
                        <article
                          key={memory.id}
                          className="rounded-2xl border border-white/10 bg-[#141b28] px-3.5 py-3 transition hover:border-cyan-300/30 hover:bg-[#172031]"
                        >
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            {memory.pinned ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-100">
                                <Pin className="h-3 w-3" />
                                Pinned
                              </span>
                            ) : null}
                            <span className={[
                              'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                              storageClassMap[memory.storage],
                            ].join(' ')}>
                              {storageLabelMap[memory.storage]}
                            </span>
                            <span className="rounded-full border border-white/15 bg-white/[0.03] px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-300">
                              {memory.kind}
                            </span>
                          </div>

                          <h3 className="text-sm font-semibold text-white sm:text-base">{memory.title}</h3>
                          <p className="mt-1 text-xs text-slate-300/90 sm:text-sm">{memory.summary}</p>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                            <p className="text-xs text-slate-400">{memory.source}</p>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400">
                              <span>{memory.updatedAt}</span>
                              <span className="h-1 w-1 rounded-full bg-slate-500" />
                              <span>Confidence: {memory.confidence}</span>
                            </div>
                          </div>
                        </article>
                      ))
                    ) : isLoading ? (
                      <div className="rounded-xl border border-white/10 bg-[#141b28] px-4 py-5 text-sm text-slate-300">
                        Building realtime memory context from chats, reminders, and projects...
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-[#141b28] px-4 py-5 text-sm text-slate-300">
                        No memory records found for this filter or search.
                      </div>
                    )}
                  </div>

                  {error ? (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {error}
                      <button
                        type="button"
                        onClick={() => {
                          void refresh();
                        }}
                        className="rounded-md border border-amber-300/35 bg-amber-300/10 px-2 py-0.5 text-[11px] font-medium text-amber-100 transition hover:bg-amber-300/20"
                      >
                        Retry sync
                      </button>
                    </div>
                  ) : null}
                </article>
              </div>

              <div className="space-y-6">
                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <BrainCircuit className="h-5 w-5 text-cyan-300" />
                    What AI Remembers
                  </h2>
                  <ul className="space-y-2">
                    {rememberedFacts.map((fact) => (
                      <li key={fact} className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5 text-sm text-slate-200">
                        {fact}
                      </li>
                    ))}
                  </ul>
                </article>

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <HardDrive className="h-5 w-5 text-cyan-300" />
                    Storage & Sync
                  </h2>

                  <div className="space-y-3">
                    <div className="rounded-xl border border-white/10 bg-[#141b28] p-3">
                      <div className="mb-2 flex items-center justify-between text-sm text-slate-200">
                        <span className="inline-flex items-center gap-2"><HardDrive className="h-4 w-4 text-cyan-300" /> Local</span>
                        <span>{storageStats.localUsed} / {storageStats.localLimit} records</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400"
                          style={{ width: `${storageStats.localPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#141b28] p-3">
                      <div className="mb-2 flex items-center justify-between text-sm text-slate-200">
                        <span className="inline-flex items-center gap-2"><Cloud className="h-4 w-4 text-blue-300" /> Cloud</span>
                        <span>{storageStats.cloudUsed} / {storageStats.cloudLimit} records</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-400 to-indigo-400"
                          style={{ width: `${storageStats.cloudPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-emerald-300/25 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-100">
                      Last sync: {storageStats.lastSyncLabel}. Local and cloud memory are kept in sync.
                    </div>
                  </div>
                </article>

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <History className="h-5 w-5 text-cyan-300" />
                    Memory Timeline
                  </h2>
                  <div className="space-y-2">
                    {memoryTimeline.map((event) => (
                      <div key={event.id} className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5">
                        <p className="text-sm text-slate-200">{event.title}</p>
                        <p className="mt-1 text-xs text-slate-400">{event.time}</p>
                      </div>
                    ))}
                  </div>
                </article>

                <article className="rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-cyan-400/12 to-blue-500/10 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <Lock className="h-5 w-5 text-cyan-300" />
                    Privacy & Safety
                  </h2>
                  <p className="text-sm text-slate-200/90">
                    Memory visibility controls and secure storage are enabled. Sensitive details remain protected by user-level access.
                  </p>
                </article>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
