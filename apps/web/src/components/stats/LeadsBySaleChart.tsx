import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const COLORS = ['#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#dbeafe', '#2563eb', '#1d4ed8'];

interface SaleData {
  displayName: string;
  total: number;
}

export function LeadsBySaleChart({ data, isLoading }: { data: SaleData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = data
    .filter((s) => s.total > 0)
    .map((s) => ({ name: s.displayName, value: s.total }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={2}
          dataKey="value"
          label={({ name, percent }: { name?: string; percent?: number }) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`}
          labelLine={false}
        >
          {chartData.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(value) => [`${value} lead`, 'Số lượng']} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
