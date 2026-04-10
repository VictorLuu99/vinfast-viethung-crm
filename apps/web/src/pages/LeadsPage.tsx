import { useState } from 'react';
import { useLeadsList } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadFilters } from '@/components/leads/LeadFilters';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { useAuth } from '@/hooks/useAuth';

export function LeadsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<{ status?: string; priority?: string; q?: string }>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const leads = useLeadsList({ ...filters, page: 1, pageSize: 50, sort: 'newest' });

  const canCreate = user && ['super_admin', 'admin', 'marketing'].includes(user.role);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Lead</h1>
        {canCreate && <CreateLeadDialog />}
      </div>
      <LeadFilters value={filters} onChange={setFilters} />
      {leads.isLoading && <p>Đang tải…</p>}
      {leads.isError && <p className="text-destructive">Lỗi tải danh sách.</p>}
      {leads.data && <LeadList items={leads.data.leads} onOpen={setOpenId} />}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
