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

  const totalLeads = chartData.reduce((sum, d) => sum + d.value, 0);

  const renderInnerLabel = (props: {
    cx?: number;
    cy?: number;
    midAngle?: number;
    innerRadius?: number;
    outerRadius?: number;
    percent?: number;
  }) => {
    const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, percent = 0 } = props;
    if (percent < 0.05) return null;
    const RADIAN = Math.PI / 180;
    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    return (
      <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600}>
        {`${(percent * 100).toFixed(0)}%`}
      </text>
    );
  };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
        <Pie
          data={chartData}
          cx="50%"
          cy="45%"
          innerRadius={55}
          outerRadius={95}
          paddingAngle={2}
          dataKey="value"
          label={renderInnerLabel}
          labelLine={false}
        >
          {chartData.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(value) => [`${value} lead`, 'Số lượng']} />
        <Legend
          verticalAlign="bottom"
          height={36}
          iconSize={10}
          formatter={(value, _entry, i) => {
            const item = chartData[i];
            if (!item) return <span className="text-xs text-foreground">{value}</span>;
            const pct = totalLeads > 0 ? ((item.value / totalLeads) * 100).toFixed(0) : '0';
            return (
              <span className="text-xs text-foreground">
                {value} ({item.value} • {pct}%)
              </span>
            );
          }}
          wrapperStyle={{ fontSize: 12 }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
