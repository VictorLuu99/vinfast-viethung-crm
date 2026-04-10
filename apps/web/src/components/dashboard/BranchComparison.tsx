interface Props {
  data: Array<{ branchName: string; total: number; closed: number; closeRate: number }>;
}

export function BranchComparison({ data }: Props) {
  const maxTotal = Math.max(...data.map(d => d.total), 1);
  return (
    <div>
      <h3 className="mb-2 font-semibold">So sánh cơ sở</h3>
      <div className="space-y-2">
        {data.map((d) => (
          <div key={d.branchName} className="flex items-center gap-2 text-sm">
            <span className="w-32 truncate font-medium">{d.branchName}</span>
            <div className="flex-1 rounded-full bg-muted h-5 overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(d.total / maxTotal) * 100}%` }} />
            </div>
            <span className="w-20 text-right">{d.closeRate}% ({d.closed}/{d.total})</span>
          </div>
        ))}
      </div>
    </div>
  );
}
