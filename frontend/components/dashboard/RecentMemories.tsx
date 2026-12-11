'use client';

import { Card } from '@/components/ui/card';
import { Brain } from 'lucide-react';
import Link from 'next/link';
import { useMemory } from '@/hooks/useMemory';

export function RecentMemories() {
  const { memories, isLoading } = useMemory();
  const recentMemories = memories.slice(0, 3);

  return (
    <Card className="border-white/10 bg-gradient-to-br from-white/5 to-white/1 p-6">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Brain className="h-5 w-5 text-white/70" />
          <h3 className="text-lg font-semibold text-white">Recent Memories</h3>
        </div>
        <Link href="/dashboard/memories" className="text-sm text-white/50 hover:text-white/80 transition-colors">
          View all
        </Link>
      </div>
      <div className="space-y-4">
        {isLoading ? (
          <div className="rounded-lg border border-white/5 bg-white/2 p-4 text-sm text-white/60">Loading recent memories...</div>
        ) : recentMemories.length > 0 ? (
          recentMemories.map((memory) => (
            <div
              key={memory.id}
              className="group rounded-lg border border-white/5 bg-white/2 p-4 transition-all hover:border-white/10 hover:bg-white/5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h4 className="text-sm font-semibold text-white transition-colors group-hover:text-cyan-300">{memory.title}</h4>
                  <p className="mt-1 text-xs text-white/55">{memory.summary}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      {memory.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center rounded-full bg-white/10 px-2 py-1 text-xs text-white/70"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <span className="text-xs text-white/40">{memory.updatedAt}</span>
                  </div>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-lg border border-white/5 bg-white/2 p-4 text-sm text-white/60">
            No memories yet. Start chatting or add a reminder to populate this feed.
          </div>
        )}
      </div>
    </Card>
  );
}