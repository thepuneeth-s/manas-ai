export type ProjectChatMessageRole = 'user' | 'assistant';

export type ProjectStatus = 'active' | 'at-risk' | 'completed';

export type ProjectChatMessage = {
  id: string;
  role: ProjectChatMessageRole;
  content: string;
  time: string;
};

export type ProjectConversation = {
  id: string;
  title: string;
  lastMessage: string;
  lastMessageAgo: string;
  messages: ProjectChatMessage[];
};

export interface ReminderSuggestion {
  id: string;
  title: string;
  description: string;
  hoursAhead: number;
  priority: 'high' | 'medium' | 'low';
}

export type ProjectWorkspace = {
  id: string;
  name: string;
  subtitle: string;
  updatedAgo: string;
  status: ProjectStatus;
  dueDate: string;
  progress: number;
  owner: string;
  tags: string[];
  memorySummary: string;
  memoryLastUpdated: string;
  instructions: string;
  aiNotes: string[];
  reminderSuggestions: ReminderSuggestion[];
  files: string[];
  conversations: ProjectConversation[];
};

export const PROJECTS: ProjectWorkspace[] = [
  {
    id: 'hotel-management-website',
    name: 'Hotel management website',
    subtitle: 'Website',
    updatedAgo: '1 month ago',
    status: 'completed',
    dueDate: 'Apr 15, 2026',
    progress: 100,
    owner: 'Personal',
    tags: ['Planning', 'Templates'],
    memorySummary: 'Guest booking flow and admin dashboard requirements are captured.',
    memoryLastUpdated: '1 month ago',
    instructions: 'Optimize conversion funnel and simplify booking interactions.',
    aiNotes: [
      'Completed baseline flow; use as template for future service dashboards.',
      'Archive stable modules and keep reminders only for maintenance checks.',
    ],
    reminderSuggestions: [
      {
        id: 'hotel-r1',
        title: 'Monthly booking analytics audit',
        description: 'Review occupancy trend and conversion funnel changes.',
        hoursAhead: 72,
        priority: 'low',
      },
    ],
    files: ['booking-flow.fig', 'pricing-rules.xlsx'],
    conversations: [
      {
        id: 'chat-booking-dashboard-review',
        title: 'Booking dashboard review',
        lastMessage: 'Updated check-in and payment touchpoints.',
        lastMessageAgo: '1 month ago',
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            content: 'Recommend adding occupancy forecast and seasonal pricing controls in admin panel.',
            time: '03:12 PM',
          },
        ],
      },
    ],
  },
];

export function getProjectById(projectId: string) {
  return PROJECTS.find((project) => project.id === projectId);
}

export function getProjectConversation(projectId: string, chatId: string) {
  const project = getProjectById(projectId);
  if (!project) {
    return undefined;
  }

  return project.conversations.find((conversation) => conversation.id === chatId);
}
