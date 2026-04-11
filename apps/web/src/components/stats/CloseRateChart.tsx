import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface SaleData {
  displayName: string;
  closeRate: number;
}

export function CloseRateChart({ data, isLoading }: { data: SaleData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = [...data]
    .sort((a, b) => b.closeRate - a.closeRate)
    .map((s) => ({ name: s.displayName, value: s.closeRate }));

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 40 + 40)}>
      <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 40 }}>
        <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(value) => [`${value}%`, 'Tỷ lệ chốt']} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} label={{ position: 'right', formatter: (v: unknown) => `${v}%`, fontSize: 12 }}>
          {chartData.map((_, i) => (
            <Cell key={i} fill={i === 0 ? '#059669' : '#10b981'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
