import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface SaleData {
  displayName: string;
  noteRate: number;
  staleRate: number;
}

export function CareQualityChart({ data, isLoading }: { data: SaleData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = data
    .map((s) => ({
      name: s.displayName,
      value: parseFloat((((s.noteRate ?? 0) + (100 - (s.staleRate ?? 0))) / 2).toFixed(1)),
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 40 + 40)}>
      <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 40 }}>
        <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(value) => [`${value}%`, 'Chăm khách']} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} label={{ position: 'right', formatter: (v: unknown) => `${v ?? ''}%`, fontSize: 12 }}>
          {chartData.map((_, i) => (
            <Cell key={i} fill={i === 0 ? '#d97706' : '#f59e0b'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
