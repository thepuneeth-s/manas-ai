'use client';

import { Plus, Search, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { useProjects } from '@/hooks/useProjects';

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

export default function ProjectsPage() {
  const router = useRouter();
  const { projects, createProject, deleteProject } = useProjects();
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectGoal, setNewProjectGoal] = useState('');
  const [createError, setCreateError] = useState('');

  const filteredProjects = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return projects;
    }

    return projects.filter((project) => {
      return (
        project.name.toLowerCase().includes(normalizedQuery) ||
        project.subtitle.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [projects, searchQuery]);

  const closeCreateModal = () => {
    setIsCreateOpen(false);
    setNewProjectName('');
    setNewProjectGoal('');
    setCreateError('');
  };

  const handleCreateProject = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedName = newProjectName.trim();
    if (!normalizedName) {
      setCreateError('Please enter a project name.');
      return;
    }

    const createdProject = createProject({
      name: normalizedName,
      goal: newProjectGoal.trim(),
    });

    if (!createdProject) {
      setCreateError('Unable to create project right now.');
      return;
    }

    closeCreateModal();
    router.push(`/projects/${createdProject.id}`);
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="projects" />

        <main className="flex flex-1 px-4 pb-6 pt-16 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-3xl font-semibold text-white sm:text-4xl">Projects</h1>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search projects"
                    className="w-44 rounded-lg border border-white/10 bg-white/[0.03] py-2 pl-9 pr-2 text-sm text-white/85 placeholder:text-white/40 outline-none transition focus:border-cyan-300/35 sm:w-56"
                    aria-label="Search projects"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-sm text-white/90 transition hover:bg-white/[0.12]"
                >
                  <Plus className="h-4 w-4" />
                  New project
                </button>
              </div>
            </header>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredProjects.map((project) => (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="group rounded-2xl border border-white/10 bg-[#0f121a]/92 p-4 transition hover:border-cyan-300/30 hover:bg-[#141a25]"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className={['rounded-full border px-2 py-0.5 text-[11px] font-semibold', statusClassMap[project.status]].join(' ')}>
                      {statusLabelMap[project.status]}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-white/45">Due {project.dueDate}</span>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();

                          const confirmed = window.confirm(`Delete project \"${project.name}\"? This action cannot be undone.`);
                          if (!confirmed) {
                            return;
                          }

                          deleteProject(project.id);
                        }}
                        className="rounded-md border border-rose-300/20 bg-rose-400/10 p-1 text-rose-200/90 transition hover:bg-rose-400/18"
                        aria-label={`Delete ${project.name}`}
                        title="Delete project"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <h2 className="line-clamp-1 text-xl font-semibold text-white/95">
                    {project.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 min-h-10 text-sm text-white/55">
                    {project.subtitle}
                  </p>
                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-white/55">
                      <span>Progress</span>
                      <span>{project.progress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400" style={{ width: `${project.progress}%` }} />
                    </div>
                  </div>
                  <p className="mt-8 text-sm text-white/45">
                    {project.updatedAgo}
                  </p>
                </Link>
              ))}
            </div>

            {filteredProjects.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0f121a]/92 px-4 py-6 text-sm text-white/55">
                No projects match your search.
              </div>
            ) : null}

            {isCreateOpen ? (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-[2px]">
                <div className="relative w-full max-w-xl rounded-3xl border border-white/12 bg-[linear-gradient(180deg,rgba(28,30,33,0.98),rgba(20,22,25,0.98))] p-5 shadow-[0_32px_90px_rgba(0,0,0,0.55)] sm:p-6">
                  <button
                    type="button"
                    onClick={closeCreateModal}
                    className="absolute right-4 top-4 rounded-lg border border-white/10 p-1.5 text-white/60 transition hover:bg-white/[0.07] hover:text-white"
                    aria-label="Close create project dialog"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <h2 className="pr-8 text-3xl font-semibold tracking-tight text-white/90 sm:text-[2.2rem]">Create a personal project</h2>

                  <form onSubmit={handleCreateProject} className="mt-4 space-y-4">
                    <div>
                      <label htmlFor="project-name" className="mb-1.5 block text-sm text-white/70">
                        What are you working on?
                      </label>
                      <input
                        id="project-name"
                        type="text"
                        autoFocus
                        value={newProjectName}
                        onChange={(event) => {
                          setNewProjectName(event.target.value);
                          if (createError) {
                            setCreateError('');
                          }
                        }}
                        placeholder="Name your project"
                        className="w-full rounded-xl border border-cyan-300/35 bg-white/[0.03] px-4 py-2.5 text-white placeholder:text-white/40 outline-none transition focus:border-cyan-200/55"
                      />
                    </div>

                    <div>
                      <label htmlFor="project-goal" className="mb-1.5 block text-sm text-white/70">
                        What are you trying to achieve?
                      </label>
                      <textarea
                        id="project-goal"
                        rows={4}
                        value={newProjectGoal}
                        onChange={(event) => setNewProjectGoal(event.target.value)}
                        placeholder="Describe your project, goals, subject, etc..."
                        className="w-full resize-none rounded-xl border border-white/12 bg-white/[0.03] px-4 py-3 text-white placeholder:text-white/40 outline-none transition focus:border-cyan-300/35"
                      />
                    </div>

                    {createError ? <p className="text-sm text-rose-300">{createError}</p> : null}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={closeCreateModal}
                        className="rounded-xl border border-white/14 bg-transparent px-4 py-2 text-sm font-medium text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!newProjectName.trim()}
                        className="rounded-xl border border-white/20 bg-white/90 px-4 py-2 text-sm font-semibold text-black transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        Create project
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            ) : null}
          </section>
        </main>
      </div>
    </div>
  );
}
