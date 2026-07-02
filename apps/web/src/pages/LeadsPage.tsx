import { useEffect, useMemo, useRef, useState } from 'react';
import { useLeadsInfinite, fetchAllLeads } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadFilters, type LeadFilterValues } from '@/components/leads/LeadFilters';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';
import { ImportLeadsDialog } from '@/components/leads/ImportLeadsDialog';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Download, Loader2 } from 'lucide-react';
import { exportLeadsToExcel } from '@/lib/export';

export function LeadsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<LeadFilterValues>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const queryFilters = {
    ...filters,
    unassigned: filters.unassigned ? '1' : undefined,
    sort: 'newest',
  };
  const leads = useLeadsInfinite(queryFilters);

  const items = useMemo(
    () => (leads.data ? leads.data.pages.flatMap((p) => p.leads) : []),
    [leads.data],
  );
  const total = leads.data?.pages[0]?.pagination.total ?? 0;

  // Lazy loading: khi sentinel cuối danh sách lọt vào viewport thì tải trang kế tiếp.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && leads.hasNextPage && !leads.isFetchingNextPage) {
          leads.fetchNextPage();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [leads.hasNextPage, leads.isFetchingNextPage, leads.fetchNextPage]);

  const canCreate = !!user;

  const handleExport = async () => {
    setExporting(true);
    try {
      const all = await fetchAllLeads(queryFilters);
      exportLeadsToExcel(all, `leads-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Lead</h1>
        <div className="flex flex-wrap gap-2">
          {items.length > 0 && (
            <Button variant="outline" size="sm" disabled={exporting} onClick={handleExport}>
              {exporting ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-1.5 h-4 w-4" />
              )}
              <span className="hidden sm:inline">{exporting ? 'Đang xuất…' : 'Xuất Excel'}</span>
              <span className="sm:hidden">Excel</span>
            </Button>
          )}
          {canCreate && <ImportLeadsDialog />}
          {canCreate && <CreateLeadDialog />}
        </div>
      </div>
      <LeadFilters value={filters} onChange={setFilters} />
      {leads.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-xl border bg-card p-4 animate-pulse"
            >
              <div className="h-10 w-10 shrink-0 rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/5 rounded bg-muted" />
                <div className="h-3 w-3/5 rounded bg-muted" />
              </div>
              <div className="h-6 w-16 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      )}
      {leads.isError && <p className="text-destructive">Lỗi tải danh sách.</p>}
      {leads.data && (
        <>
          <LeadList items={items} onOpen={setOpenId} />
          <div ref={sentinelRef} />
          {leads.isFetchingNextPage && (
            <div className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải thêm…
            </div>
          )}
          {items.length > 0 && (
            <p className="text-center text-xs text-muted-foreground">
              Đã hiển thị {items.length}/{total} lead
              {leads.hasNextPage && !leads.isFetchingNextPage ? ' — cuộn xuống để xem thêm' : ''}
            </p>
          )}
        </>
      )}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
