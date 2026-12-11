'use client';

import { PageHeader } from '@/components/shared/PageHeader';
import { Card } from '@/components/ui/card';
import { BarChart, LineChart, PieChart, TrendingUp } from 'lucide-react';

export default function AnalyticsPage() {
  const stats = [
    { label: 'Total Interactions', value: '1,248', change: '+12%', icon: TrendingUp },
    { label: 'Memory Retention', value: '94%', change: '+3%', icon: TrendingUp },
    { label: 'Avg Response Time', value: '240ms', change: '-15%', icon: TrendingUp },
    { label: 'User Satisfaction', value: '4.8/5', change: '+0.2', icon: TrendingUp },
  ];

  return (
    <section className="mx-auto max-w-6xl px-6 py-12 lg:px-8">
      <PageHeader 
        title="Analytics" 
        description="Monitor usage patterns and AI assistant performance."
      />

      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, idx) => (
          <Card key={idx} className="border-white/10 bg-gradient-to-br from-white/5 to-white/1 p-6">
            <p className="text-sm text-white/60 font-medium">{stat.label}</p>
            <div className="mt-3 flex items-end justify-between">
              <p className="text-3xl font-bold text-white">{stat.value}</p>
              <span className="text-xs font-semibold text-green-400">{stat.change}</span>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <Card className="border-white/10 bg-gradient-to-br from-white/5 to-white/1 p-8">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white">Interactions Over Time</h3>
            <LineChart className="h-5 w-5 text-white/40" />
          </div>
          <div className="h-64 flex items-center justify-center rounded-lg bg-white/2">
            <div className="text-center">
              <LineChart className="mx-auto h-12 w-12 text-white/20 mb-2" />
              <p className="text-sm text-white/40">Chart placeholder</p>
            </div>
          </div>
        </Card>

        <Card className="border-white/10 bg-gradient-to-br from-white/5 to-white/1 p-8">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white">Memory Distribution</h3>
            <PieChart className="h-5 w-5 text-white/40" />
          </div>
          <div className="h-64 flex items-center justify-center rounded-lg bg-white/2">
            <div className="text-center">
              <PieChart className="mx-auto h-12 w-12 text-white/20 mb-2" />
              <p className="text-sm text-white/40">Chart placeholder</p>
            </div>
          </div>
        </Card>

        <Card className="border-white/10 bg-gradient-to-br from-white/5 to-white/1 p-8 lg:col-span-2">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white">Feature Usage</h3>
            <BarChart className="h-5 w-5 text-white/40" />
          </div>
          <div className="h-64 flex items-center justify-center rounded-lg bg-white/2">
            <div className="text-center">
              <BarChart className="mx-auto h-12 w-12 text-white/20 mb-2" />
              <p className="text-sm text-white/40">Chart placeholder</p>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
