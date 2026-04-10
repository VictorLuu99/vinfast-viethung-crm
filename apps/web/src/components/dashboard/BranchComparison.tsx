import { Card } from '@/components/ui/card';

interface Props {
  data: Array<{ branchName: string; total: number; closed: number; closeRate: number }>;
}

export function BranchComparison({ data }: Props) {
  const maxTotal = Math.max(...data.map((d) => d.total), 1);
  return (
    <Card className="p-4">
      <h3 className="mb-3 font-semibold text-sm md:text-base">So sánh cơ sở</h3>
      <div className="space-y-2.5">
        {data.map((d) => (
          <div key={d.branchName} className="flex items-center gap-2 text-sm">
            <span className="w-16 md:w-32 truncate text-xs md:text-sm font-medium">
              {d.branchName}
            </span>
            <div className="flex-1 rounded-full bg-muted h-4 md:h-5 overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${(d.total / maxTotal) * 100}%` }}
              />
            </div>
            <span className="w-16 md:w-24 text-right text-xs md:text-sm whitespace-nowrap">
              {d.closeRate}% ({d.closed}/{d.total})
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
