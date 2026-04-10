import { useState } from 'react';
import { useLeadsList } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadFilters } from '@/components/leads/LeadFilters';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';
import { ImportLeadsDialog } from '@/components/leads/ImportLeadsDialog';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { exportLeadsToExcel } from '@/lib/export';

export function LeadsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<{ status?: string; priority?: string; q?: string }>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const leads = useLeadsList({ ...filters, page: 1, pageSize: 50, sort: 'newest' });

  const canCreate = !!user; // all roles can create

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Lead</h1>
        <div className="flex gap-2">
          {leads.data && leads.data.leads.length > 0 && (
            <Button
              variant="outline"
              onClick={() => exportLeadsToExcel(leads.data!.leads, `leads-${new Date().toISOString().slice(0, 10)}.xlsx`)}
            >
              Xuất Excel
            </Button>
          )}
          {canCreate && <ImportLeadsDialog />}
          {canCreate && <CreateLeadDialog />}
        </div>
      </div>
      <LeadFilters value={filters} onChange={setFilters} />
      {leads.isLoading && <p>Đang tải…</p>}
      {leads.isError && <p className="text-destructive">Lỗi tải danh sách.</p>}
      {leads.data && <LeadList items={leads.data.leads} onOpen={setOpenId} />}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
