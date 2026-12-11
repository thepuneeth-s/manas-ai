'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowRight,
  BellRing,
  Blocks,
  BrainCircuit,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Command,
  HardDrive,
  LockKeyhole,
  MessageSquareText,
  Mic2,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  History,
  type LucideIcon,
} from 'lucide-react';

type DemoTab = 'chat' | 'memory' | 'reminders' | 'connectors';
type DemoMessage = { role: 'user' | 'assistant'; text: string };

const featureLinks: Array<{
  title: string;
  description: string;
  href: string;
  label: string;
  icon: LucideIcon;
  accent: string;
}> = [
  {
    title: 'A conversation that keeps context',
    description: 'Chat with Manas, choose a response style, switch models, and pick up where an earlier conversation left off.',
    href: '/home',
    label: 'Open assistant',
    icon: MessageSquareText,
    accent: 'text-cyan-300',
  },
  {
    title: 'Memory you can actually find',
    description: 'Search remembered conversations, preferences, tasks, and profile details. Browse the timeline and pin what matters.',
    href: '/memories',
    label: 'Explore memory',
    icon: BrainCircuit,
    accent: 'text-lime-300',
  },
  {
    title: 'Follow-through, built in',
    description: 'Create and organize reminders, review suggested follow-ups, and connect delivery channels when you are ready.',
    href: '/reminders',
    label: 'View reminders',
    icon: CalendarClock,
    accent: 'text-amber-300',
  },
  {
    title: 'Your work, kept together',
    description: 'Group conversations into projects, revisit recent chats, and see a useful overview of your activity.',
    href: '/projects',
    label: 'Browse projects',
    icon: Blocks,
    accent: 'text-sky-300',
  },
  {
    title: 'Pick up the conversation',
    description: 'Return to recent chats and project threads without losing the trail of what you were working on.',
    href: '/recents',
    label: 'View recent chats',
    icon: History,
    accent: 'text-rose-200',
  },
  {
    title: 'See the bigger picture',
    description: 'Review memory activity and interaction patterns in one place, with an overview shaped by your workspace.',
    href: '/analytics',
    label: 'Open analytics',
    icon: Sparkles,
    accent: 'text-amber-200',
  },
];

const initialMessages: DemoMessage[] = [
  { role: 'user', text: 'Help me stay on top of the community garden launch.' },
  {
    role: 'assistant',
    text: 'Absolutely. I can keep the launch details together, help you plan next steps, and turn follow-ups into reminders. What is the next date you need to keep in mind?',
  },
];

const memorySamples = [
  { kind: 'Preference', title: 'Writing style', text: 'Prefers short, warm updates with a clear next step.', tag: 'Preference' },
  { kind: 'Chat', title: 'Community garden launch', text: 'Planning volunteer orientation and a neighborhood kickoff.', tag: 'Conversation' },
  { kind: 'Task', title: 'Prepare volunteer welcome kit', text: 'Include the site map, tool checklist, and Saturday schedule.', tag: 'Follow-up' },
  { kind: 'Profile', title: 'Working hours', text: 'Usually available for planning after 4:30 pm.', tag: 'Profile' },
];

const initialReminders = [
  { title: 'Send the volunteer sign-up link', date: 'Today · 4:30 pm', done: false },
  { title: 'Confirm tool delivery with Maya', date: 'Tomorrow · 10:00 am', done: false },
  { title: 'Share the garden site map', date: 'Friday · 2:00 pm', done: true },
];

const connectorSamples = [
  { name: 'Google Calendar', note: 'Sync reminder events', icon: CalendarClock },
  { name: 'Gmail', note: 'Email summaries and reminders', icon: Cloud },
  { name: 'Notifications', note: 'Receive timely alerts', icon: BellRing },
  { name: 'Messages', note: 'Get updates by text', icon: MessageSquareText },
];

function makeReply(message: string) {
  const prompt = message.toLowerCase();
  if (prompt.includes('remind') || prompt.includes('tomorrow') || prompt.includes('date')) {
    return 'I can help make that a reminder. In your workspace, you can set the time and priority, then choose how you want to receive the notification.';
  }
  if (prompt.includes('remember') || prompt.includes('garden') || prompt.includes('volunteer')) {
    return 'Your garden launch notes are grouped together. The next steps in this preview are the volunteer sign-up link, Maya’s tool delivery, and the site map. Open Memory Vault to search and manage real saved details.';
  }
  return 'Got it. Manas can keep related conversations and follow-ups together, so you can return to the thread without starting over. Try the live assistant to use your own context.';
}

function DemoWindow({
  activeTab,
  setActiveTab,
}: {
  activeTab: DemoTab;
  setActiveTab: (tab: DemoTab) => void;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');
  const [memoryQuery, setMemoryQuery] = useState('');
  const [memoryFilter, setMemoryFilter] = useState('All');
  const [reminders, setReminders] = useState(initialReminders);
  const [newReminder, setNewReminder] = useState('');
  const [enabledConnectors, setEnabledConnectors] = useState<string[]>(['Notifications']);

  const visibleMemories = useMemo(() => {
    const query = memoryQuery.trim().toLowerCase();
    return memorySamples.filter((memory) => {
      const matchesFilter = memoryFilter === 'All' || memory.kind === memoryFilter;
      const matchesQuery = !query || `${memory.title} ${memory.text} ${memory.tag}`.toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });
  }, [memoryFilter, memoryQuery]);

  const sendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setMessages((current) => [...current, { role: 'user', text }, { role: 'assistant', text: makeReply(text) }]);
    setDraft('');
  };

  const addReminder = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newReminder.trim();
    if (!title) return;
    setReminders((current) => [...current, { title, date: 'Just added · Demo', done: false }]);
    setNewReminder('');
  };

  const tabs: Array<{ key: DemoTab; label: string; icon: LucideIcon }> = [
    { key: 'chat', label: 'Chat', icon: MessageSquareText },
    { key: 'memory', label: 'Memory', icon: BrainCircuit },
    { key: 'reminders', label: 'Reminders', icon: BellRing },
    { key: 'connectors', label: 'Connectors', icon: Blocks },
  ];

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-[1.4rem] border border-white/10 bg-[#111717] shadow-[0_30px_90px_rgba(0,0,0,0.42)]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-lg border border-cyan-200/20 bg-cyan-200/10 text-cyan-200">
            <BrainCircuit className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Manas workspace</p>
            <p className="text-[11px] text-white/45">Interactive preview · sample data</p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 rounded-full border border-lime-200/20 bg-lime-200/[0.07] px-2.5 py-1 text-[10px] font-medium text-lime-200">
          <span className="h-1.5 w-1.5 rounded-full bg-lime-300" /> Preview mode
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1 border-b border-white/[0.08] px-3 py-2 sm:px-4" role="tablist" aria-label="Feature preview">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-1.5 py-2 text-[10px] font-medium transition sm:gap-2 sm:px-3 sm:text-xs ${activeTab === key ? 'bg-white/10 text-white' : 'text-white/50 hover:bg-white/[0.05] hover:text-white/80'}`}
          >
            <Icon className="h-3.5 w-3.5" />{label}
          </button>
        ))}
      </div>

      <div className="min-h-[365px] p-4 sm:min-h-[390px] sm:p-5">
        {activeTab === 'chat' && (
          <div className="flex min-h-[330px] flex-col">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-white">Garden launch planning</p>
                <p className="mt-0.5 text-[11px] text-white/45">A conversation with context</p>
              </div>
              <button type="button" title="Read sample response" aria-label="Read sample response" className="rounded-md p-2 text-white/45 hover:bg-white/[0.06] hover:text-white"><Volume2 className="h-4 w-4" /></button>
            </div>
            <div className="mb-4 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
              {messages.map((message, index) => (
                <div key={`${index}-${message.role}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <p className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-5 ${message.role === 'user' ? 'rounded-br-sm bg-cyan-100 text-[#102023]' : 'rounded-bl-sm border border-white/[0.08] bg-white/[0.04] text-white/75'}`}>
                    {message.text}
                  </p>
                </div>
              ))}
            </div>
            <form onSubmit={sendMessage} className="flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0c1111] p-1.5 pl-3">
              <input value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Try a sample message" placeholder="Ask about the garden launch..." className="min-w-0 flex-1 bg-transparent py-2 text-xs text-white outline-none placeholder:text-white/35" />
              <button type="button" title="Voice input is available in the live assistant" aria-label="Voice input is available in the live assistant" className="rounded-lg p-2 text-white/40 hover:bg-white/[0.06] hover:text-white"><Mic2 className="h-4 w-4" /></button>
              <button type="submit" title="Send sample message" aria-label="Send sample message" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-cyan-100 text-[#102023] transition hover:bg-white"><Send className="h-3.5 w-3.5" /></button>
            </form>
            <p className="mt-2 text-[10px] text-white/35">This preview uses sample replies. Open the assistant for live AI chat and voice.</p>
          </div>
        )}

        {activeTab === 'memory' && (
          <div>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Memory Vault</p><p className="mt-0.5 text-[11px] text-white/45">Find the useful details in the thread</p></div>
              <span className="text-[11px] text-white/45">4 sample records</span>
            </div>
            <label className="mb-3 flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0c1111] px-3 py-2.5">
              <Search className="h-3.5 w-3.5 text-white/40" />
              <input value={memoryQuery} onChange={(event) => setMemoryQuery(event.target.value)} aria-label="Search sample memories" placeholder="Search memories..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35" />
            </label>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {['All', 'Chat', 'Preference', 'Task', 'Profile'].map((filter) => (
                <button key={filter} type="button" onClick={() => setMemoryFilter(filter)} className={`rounded-md px-2.5 py-1.5 text-[10px] transition ${memoryFilter === filter ? 'bg-lime-200/15 text-lime-100' : 'bg-white/[0.04] text-white/50 hover:text-white/80'}`}>{filter}</button>
              ))}
            </div>
            <div className="space-y-2">
              {visibleMemories.map((memory) => (
                <article key={memory.title} className="flex items-start gap-3 rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-lime-300" />
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-medium text-white/85">{memory.title}</p><span className="text-[9px] uppercase tracking-wide text-lime-200/65">{memory.tag}</span></div><p className="mt-1 text-[11px] leading-4 text-white/45">{memory.text}</p></div>
                </article>
              ))}
              {visibleMemories.length === 0 && <p className="py-8 text-center text-xs text-white/45">No sample memories match that search.</p>}
            </div>
          </div>
        )}

        {activeTab === 'reminders' && (
          <div>
            <div className="mb-4 flex items-end justify-between gap-3"><div><p className="text-sm font-medium text-white">A little help with follow-through</p><p className="mt-0.5 text-[11px] text-white/45">Check off or add a sample reminder</p></div><span className="rounded-md bg-amber-200/10 px-2 py-1 text-[10px] text-amber-100">{reminders.filter((reminder) => !reminder.done).length} open</span></div>
            <div className="space-y-2">
              {reminders.map((reminder, index) => (
                <button key={`${reminder.title}-${index}`} type="button" onClick={() => setReminders((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, done: !item.done } : item))} aria-pressed={reminder.done} className="flex w-full items-center gap-3 rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-3 text-left transition hover:bg-white/[0.05]">
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${reminder.done ? 'border-lime-200/50 bg-lime-200/15 text-lime-200' : 'border-white/20 text-transparent'}`}><Check className="h-3 w-3" /></span>
                  <span className="min-w-0 flex-1"><span className={`block truncate text-xs ${reminder.done ? 'text-white/40 line-through' : 'text-white/85'}`}>{reminder.title}</span><span className="mt-1 block text-[10px] text-white/40">{reminder.date}</span></span>
                  <ChevronRight className="h-3.5 w-3.5 text-white/25" />
                </button>
              ))}
            </div>
            <form onSubmit={addReminder} className="mt-3 flex gap-2">
              <input value={newReminder} onChange={(event) => setNewReminder(event.target.value)} aria-label="New sample reminder" placeholder="Add a sample reminder..." className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-[#0c1111] px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-amber-200/40" />
              <button type="submit" title="Add reminder" aria-label="Add reminder" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-[#20190d] transition hover:bg-white"><Plus className="h-4 w-4" /></button>
            </form>
          </div>
        )}

        {activeTab === 'connectors' && (
          <div>
            <div className="mb-4"><p className="text-sm font-medium text-white">Your tools, connected when you choose</p><p className="mt-0.5 text-[11px] text-white/45">Toggle these sample controls; connect real accounts in the workspace</p></div>
            <div className="space-y-2">
              {connectorSamples.map(({ name, note, icon: Icon }) => {
                const enabled = enabledConnectors.includes(name);
                return (
                  <div key={name} className="flex items-center gap-3 rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-white/[0.06] text-cyan-200"><Icon className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1"><p className="text-xs font-medium text-white/85">{name}</p><p className="mt-0.5 text-[10px] text-white/40">{note}</p></div>
                    <button type="button" role="switch" aria-checked={enabled} aria-label={`${enabled ? 'Disable' : 'Enable'} ${name} sample connector`} onClick={() => setEnabledConnectors((current) => enabled ? current.filter((item) => item !== name) : [...current, name])} className={`relative h-5 w-9 shrink-0 rounded-full transition ${enabled ? 'bg-lime-300/80' : 'bg-white/15'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${enabled ? 'left-[18px]' : 'left-0.5'}`} /></button>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[10px] text-white/40"><LockKeyhole className="h-3 w-3" />Live connections require your authorization in Settings.</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-white/[0.02] px-4 py-3 sm:px-5">
        <span className="text-[10px] text-white/40">Demo controls only change this preview.</span>
        <Link href={activeTab === 'chat' ? '/home' : activeTab === 'memory' ? '/memories' : activeTab === 'reminders' ? '/reminders' : '/customize'} className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-100 transition hover:text-white">
          Try {activeTab === 'chat' ? 'the assistant' : activeTab === 'memory' ? 'Memory Vault' : activeTab === 'reminders' ? 'reminders' : 'connectors'} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

export default function VistaDemoPage() {
  const [activeTab, setActiveTab] = useState<DemoTab>('chat');

  return (
    <div className="min-h-screen overflow-hidden bg-[#101414] text-[#f4f3ed] selection:bg-lime-200/30">
      <div className="pointer-events-none fixed inset-0 -z-0 opacity-[0.13]" style={{ backgroundImage: 'linear-gradient(rgba(220,255,240,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(220,255,240,.12) 1px, transparent 1px)', backgroundSize: '56px 56px', maskImage: 'linear-gradient(to bottom, black, transparent 75%)' }} />
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8 lg:px-12">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Manas AI home">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-cyan-200/20 bg-cyan-100/[0.08] text-cyan-100"><BrainCircuit className="h-5 w-5" /></span>
          <span className="text-sm font-semibold tracking-wide">MANAS <span className="text-cyan-200">AI</span></span>
        </Link>
        <nav className="hidden items-center gap-7 text-xs text-white/60 md:flex" aria-label="Main navigation">
          <a href="#experience" className="transition hover:text-white">Experience</a>
          <a href="#features" className="transition hover:text-white">Features</a>
          <a href="#privacy" className="transition hover:text-white">Privacy</a>
        </nav>
        <Link href="/home" className="inline-flex items-center gap-2 rounded-lg bg-[#d7f6a0] px-3.5 py-2.5 text-xs font-semibold text-[#17200e] transition hover:bg-white sm:px-4">
          Open Manas <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      <section className="relative z-10 mx-auto grid max-w-7xl items-center gap-10 px-5 pb-16 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[0.92fr_1.08fr] lg:gap-14 lg:px-12 lg:pb-24 lg:pt-20">
        <div className="min-w-0 animate-rise">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-lime-200/20 bg-lime-200/[0.06] px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-lime-100/90">
            <Sparkles className="h-3.5 w-3.5" /> Your AI memory workspace
          </div>
          <h1 className="max-w-xl text-[2.8rem] font-semibold leading-[1.04] sm:text-6xl lg:text-[4.25rem]">Keep the thread.<br /><span className="font-response font-normal italic text-cyan-100">Lose the busywork.</span></h1>
          <p className="mt-6 max-w-lg text-sm leading-6 text-white/60 sm:text-base sm:leading-7">Meet Manas AI: a personal assistant for conversations, useful memory, and the follow-ups you meant to remember.</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a href="#experience" className="inline-flex items-center gap-2 rounded-lg bg-cyan-100 px-4 py-3 text-sm font-semibold text-[#101b1c] transition hover:bg-white">Explore the demo <ArrowDown className="h-4 w-4" /></a>
            <Link href="/register" className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-3 text-sm font-medium text-white/85 transition hover:border-white/35 hover:bg-white/[0.04]">Create your workspace <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="mt-9 flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-white/45">
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-lime-200" /> Chat and voice</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-lime-200" /> Searchable memory</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-lime-200" /> Follow-up reminders</span>
          </div>
        </div>

        <div className="relative min-w-0 animate-rise-delayed">
          <div className="absolute -inset-8 -z-10 rounded-[2rem] bg-[radial-gradient(ellipse_at_55%_45%,rgba(75,190,186,0.16),transparent_68%)]" />
          <DemoWindow activeTab={activeTab} setActiveTab={setActiveTab} />
        </div>
      </section>

      <section id="experience" className="relative z-10 border-y border-white/[0.08] bg-[#171c1b]/80">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16 lg:px-12 lg:py-20">
          <div className="lg:sticky lg:top-10 lg:self-start">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-200">Inside Manas</p>
            <h2 className="mt-3 max-w-md text-3xl font-semibold leading-tight tracking-[-0.025em] sm:text-4xl">One place for the thought and what comes next.</h2>
            <p className="mt-4 max-w-md text-sm leading-6 text-white/55">Try the preview on the right. It is interactive, intentionally uses sample data, and gives you a feel for the real workspace.</p>
            <div className="mt-6 flex items-center gap-2 text-xs text-white/40"><Command className="h-4 w-4" /> Switch tabs to explore each part</div>
          </div>
          <div className="min-w-0 divide-y divide-white/10 border-y border-white/10">
            {[
              { number: '01', title: 'Talk it through', text: 'Start with a question, a plan, or a passing thought.', icon: MessageSquareText, tab: 'chat' as const },
              { number: '02', title: 'Keep what matters', text: 'Find useful details again in a searchable memory vault.', icon: BrainCircuit, tab: 'memory' as const },
              { number: '03', title: 'Turn it into action', text: 'Collect next steps and give them a time and place.', icon: BellRing, tab: 'reminders' as const },
              { number: '04', title: 'Bring your tools along', text: 'Connect supported services when you are ready.', icon: Blocks, tab: 'connectors' as const },
            ].map(({ number, title, text, icon: Icon, tab }) => (
              <button key={number} type="button" onClick={() => setActiveTab(tab)} className="group flex w-full items-center gap-4 py-4 text-left transition hover:bg-white/[0.025] sm:py-5">
                <span className="w-7 shrink-0 font-mono text-[10px] text-white/30">{number}</span>
                <Icon className="h-4 w-4 shrink-0 text-cyan-200/75 transition group-hover:text-cyan-100" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-white/90">{title}</span><span className="mt-1 block text-xs leading-5 text-white/45">{text}</span></span>
                <ArrowRight className="h-4 w-4 shrink-0 text-white/25 transition group-hover:translate-x-0.5 group-hover:text-white/70" />
              </button>
            ))}
            <p className="pt-4 text-[10px] text-white/35">Select a step to change the interactive preview above.</p>
          </div>
        </div>
      </section>

      <section id="features" className="relative z-10 mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:px-12 lg:py-24">
        <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-lime-200">Designed to work together</p><h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-[-0.025em] sm:text-4xl">From a passing thought to a finished follow-up.</h2></div>
          <Link href="/dashboard" className="inline-flex items-center gap-2 text-xs font-medium text-cyan-100 hover:text-white">See your overview <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <div className="grid border-y border-white/10 sm:grid-cols-2">
          {featureLinks.map(({ title, description, href, label, icon: Icon, accent }, index) => (
            <article key={title} className={`group py-7 sm:px-6 sm:py-8 ${index % 2 === 0 ? 'sm:border-r sm:border-white/10' : ''} ${index < 2 ? 'sm:border-b sm:border-white/10' : ''} ${index % 2 === 0 ? 'sm:pl-0' : 'sm:pr-0'}`}>
              <Icon className={`h-5 w-5 ${accent}`} />
              <h3 className="mt-5 text-lg font-medium text-white">{title}</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-white/50">{description}</p>
              <Link href={href} className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-white/70 transition group-hover:text-white">{label}<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
            </article>
          ))}
        </div>
      </section>

      <section id="privacy" className="relative z-10 border-y border-white/[0.08] bg-[#171c1b]/80">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 sm:py-18 lg:grid-cols-[1fr_0.85fr] lg:items-center lg:px-12 lg:py-20">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">Your workspace, your settings</p>
            <h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-[-0.025em] sm:text-4xl">Useful context, with room for privacy.</h2>
            <p className="mt-4 max-w-xl text-sm leading-6 text-white/55">Choose your AI model, manage integrations, and use incognito mode when a conversation should stay out of memory. Local and cloud options depend on your setup.</p>
            <Link href="/settings" className="mt-6 inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-white/80 transition hover:border-white/30 hover:bg-white/[0.04]">Explore settings <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
            {[
              { icon: ShieldCheck, title: 'Incognito mode', detail: 'Pause memory capture' },
              { icon: LockKeyhole, title: 'Account controls', detail: 'Manage your workspace' },
              { icon: HardDrive, title: 'Local options', detail: 'Use supported local models' },
              { icon: Cloud, title: 'Cloud sync', detail: 'Connect supported services' },
            ].map(({ icon: Icon, title, detail }) => (
              <div key={title} className="bg-[#111615] p-4 sm:p-5"><Icon className="h-4 w-4 text-cyan-200" /><p className="mt-4 text-xs font-medium text-white/85">{title}</p><p className="mt-1 text-[10px] leading-4 text-white/40">{detail}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative z-10 mx-auto grid max-w-7xl gap-8 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1fr_0.8fr] lg:items-center lg:px-12">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-200">A clearer head starts here</p>
          <h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-[-0.025em] sm:text-4xl">Bring your next thought into focus.</h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-white/55">Start a conversation, see what Manas can remember, and decide which parts belong in your day-to-day workflow.</p>
        </div>
        <div className="flex flex-wrap gap-3 lg:justify-end">
          <Link href="/home" className="inline-flex items-center gap-2 rounded-lg bg-cyan-100 px-5 py-3 text-sm font-semibold text-[#101b1c] transition hover:bg-white">Open the assistant <ArrowRight className="h-4 w-4" /></Link>
          <Link href="/register" className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-5 py-3 text-sm font-medium text-white/80 transition hover:border-white/35 hover:bg-white/[0.04]">Create an account <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/[0.08]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 text-[10px] text-white/40 sm:px-8 lg:px-12">
          <Link href="/" className="flex items-center gap-2 text-white/65"><Image src="/brand/manas-ai-logo2.png" alt="" width={22} height={22} className="h-5 w-5 object-contain" /> Manas AI</Link>
          <span>Product preview uses sample content. Live features depend on your account and configuration.</span>
          <Link href="/" className="transition hover:text-white/75">Back to home <ArrowRight className="ml-1 inline h-3 w-3 -rotate-45" /></Link>
        </div>
      </footer>
    </div>
  );
}