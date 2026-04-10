import { Card } from '@/components/ui/card';
import { STATUS_LABELS, STATUS_COLORS } from '@/components/leads/status';

interface Props {
  data: Array<{ status: string; count: number }>;
}

export function StatusPipeline({ data }: Props) {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <Card className="p-4">
      <h3 className="mb-3 font-semibold text-sm md:text-base">Phan bo trang thai</h3>
      <div className="space-y-2">
        {data
          .sort((a, b) => b.count - a.count)
          .map((d) => (
            <div key={d.status} className="flex items-center gap-2 text-sm">
              <span className="w-24 md:w-32 truncate text-xs md:text-sm">
                {STATUS_LABELS[d.status] ?? d.status}
              </span>
              <div className="flex-1 rounded-full bg-muted h-3 md:h-4 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${STATUS_COLORS[d.status]?.split(' ')[0] ?? 'bg-blue-200'}`}
                  style={{ width: `${(d.count / total) * 100}%` }}
                />
              </div>
              <span className="w-8 md:w-12 text-right text-muted-foreground text-xs md:text-sm">
                {d.count}
              </span>
            </div>
          ))}
      </div>
    </Card>
  );
}
