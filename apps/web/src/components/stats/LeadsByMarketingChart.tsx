export function LeadsByMarketingChart({ data, isLoading }: { data: any[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;
  return <div className="h-64">Chart placeholder</div>;
}
