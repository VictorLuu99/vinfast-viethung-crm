import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const COLORS = ['#a855f7', '#c084fc', '#d8b4fe', '#e9d5ff', '#f3e8ff', '#9333ea', '#7e22ce'];

interface MktData {
  displayName: string;
  totalLeads: number;
}

export function LeadsByMarketingChart({ data, isLoading }: { data: MktData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = data
    .filter((m) => m.totalLeads > 0)
    .map((m) => ({ name: m.displayName, value: m.totalLeads }));

  if (chartData.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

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
          label={({ name, percent }: { name?: string; percent?: number }) =>
            `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`
          }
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
