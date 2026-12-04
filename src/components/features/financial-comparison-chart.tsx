'use client';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export function FinancialComparisonChart({ data, label }: { data: Array<{ name: string; value: number }>; label: string }) {
  return <div className="h-[250px] w-full" role="img" aria-label={label}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
        <YAxis hide />
        <Tooltip />
        <Bar dataKey="value" fill="#2E7D32" radius={[8, 8, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}
