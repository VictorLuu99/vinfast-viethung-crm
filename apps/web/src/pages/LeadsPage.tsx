import { useState } from 'react';
import { useLeadsList } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadFilters } from '@/components/leads/LeadFilters';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';
import { ImportLeadsDialog } from '@/components/leads/ImportLeadsDialog';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Download } from 'lucide-react';
import { exportLeadsToExcel } from '@/lib/export';

export function LeadsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<{
    status?: string;
    priority?: string;
    q?: string;
    unassigned?: boolean;
    mktId?: string;
    shift?: string;
  }>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const leads = useLeadsList({
    ...filters,
    unassigned: filters.unassigned ? '1' : undefined,
    page: 1,
    pageSize: 50,
    sort: 'newest',
  });

  const canCreate = !!user;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Lead</h1>
        <div className="flex flex-wrap gap-2">
          {leads.data && leads.data.leads.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportLeadsToExcel(
                  leads.data!.leads,
                  `leads-${new Date().toISOString().slice(0, 10)}.xlsx`,
                )
              }
            >
              <Download className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Xuất Excel</span>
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
      {leads.data && <LeadList items={leads.data.leads} onOpen={setOpenId} />}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
