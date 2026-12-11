import { Card } from '@/components/ui/card';
import { MessageSquare, Plus, Settings } from 'lucide-react';

export function QuickActions() {
  const actions = [
    {
      label: 'New Chat',
      icon: MessageSquare,
      href: '#',
      color: 'from-blue-500/20 to-blue-500/5',
    },
    {
      label: 'Save Memory',
      icon: Plus,
      href: '#',
      color: 'from-purple-500/20 to-purple-500/5',
    },
    {
      label: 'Set Reminder',
      icon: Settings,
      href: '#',
      color: 'from-orange-500/20 to-orange-500/5',
    },
  ];

  return (
    <Card className="border-white/10 bg-gradient-to-br from-white/5 to-white/1 p-6">
      <h3 className="text-lg font-semibold text-white mb-4">Quick Actions</h3>
      <div className="space-y-3">
        {actions.map((action, idx) => (
          <button
            key={idx}
            className={`w-full rounded-lg bg-gradient-to-r ${action.color} border border-white/10 p-4 text-left hover:border-white/20 transition-colors`}
          >
            <div className="flex items-center gap-3">
              <action.icon className="h-5 w-5 text-white/70" />
              <span className="text-sm font-medium text-white">{action.label}</span>
            </div>
          </button>
        ))}
      </div>
    </Card>
  );
}